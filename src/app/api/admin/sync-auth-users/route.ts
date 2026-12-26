import { NextRequest, NextResponse } from 'next/server';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { getAdminApp, verifyFirebaseBearerToken } from '@/lib/push-server';
import { isOwnerHandleOrId } from '@/lib/ownership';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface OrphanUserSummary {
  id: string;
  username: string;
  displayName: string;
  email?: string;
}

async function listAllAuthUserIds(adminApp: NonNullable<ReturnType<typeof getAdminApp>>): Promise<Set<string>> {
  const adminAuth = getAdminAuth(adminApp);
  const activeUids = new Set<string>();
  let nextPageToken: string | undefined;

  do {
    const result = await adminAuth.listUsers(1000, nextPageToken);
    for (const userRecord of result.users) {
      activeUids.add(userRecord.uid);
    }
    nextPageToken = result.pageToken;
  } while (nextPageToken);

  return activeUids;
}

async function findOrphanFirestoreUsers(adminApp: NonNullable<ReturnType<typeof getAdminApp>>) {
  const activeUids = await listAllAuthUserIds(adminApp);
  const adminDb = getAdminFirestore(adminApp);
  const usersSnap = await adminDb.collection('users').get();

  const orphans: OrphanUserSummary[] = [];
  for (const docSnap of usersSnap.docs) {
    const data = docSnap.data();
    const isProtected = isOwnerHandleOrId(
      docSnap.id,
      data?.username,
      data?.email,
      data?.emailVerified
    );
    if (isProtected) continue;
    if (!activeUids.has(docSnap.id)) {
      orphans.push({
        id: docSnap.id,
        username: String(data?.username || 'unknown'),
        displayName: String(data?.displayName || data?.username || 'Deleted User'),
        email: typeof data?.email === 'string' ? data.email : undefined,
      });
    }
  }

  return {
    activeAuthCount: activeUids.size,
    totalFirestoreUsers: usersSnap.size,
    orphans,
  };
}

async function deleteQueryDocs(
  adminDb: FirebaseFirestore.Firestore,
  queryRef: FirebaseFirestore.Query
): Promise<number> {
  const snap = await queryRef.get();
  if (snap.empty) return 0;

  let deleted = 0;
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = adminDb.batch();
    const chunk = snap.docs.slice(i, i + 400);
    for (const docSnap of chunk) {
      batch.delete(docSnap.ref);
      deleted++;
    }
    await batch.commit();
  }
  return deleted;
}

async function requireAuthorizedOwner(req: NextRequest) {
  const caller = await verifyFirebaseBearerToken(req);
  if (!caller) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  if (!isOwnerHandleOrId(caller.uid, null, caller.email, caller.emailVerified)) {
    return { error: NextResponse.json({ error: 'Owner access required' }, { status: 403 }) };
  }
  return { caller };
}

export async function GET(req: NextRequest) {
  const authResult = await requireAuthorizedOwner(req);
  if (authResult.error) return authResult.error;

  const adminApp = getAdminApp();
  if (!adminApp) {
    return NextResponse.json({
      configured: false,
      activeAuthCount: null,
      totalFirestoreUsers: null,
      orphans: [],
    });
  }

  try {
    const summary = await findOrphanFirestoreUsers(adminApp);
    return NextResponse.json({
      configured: true,
      ...summary,
    });
  } catch (err) {
    console.error('Failed to scan Firebase Auth vs Firestore users:', err);
    return NextResponse.json(
      { error: 'Unable to compare Firebase Authentication users right now.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const authResult = await requireAuthorizedOwner(req);
  if (authResult.error) return authResult.error;

  const adminApp = getAdminApp();
  if (!adminApp) {
    return NextResponse.json(
      { configured: false, error: 'Firebase Admin SDK key is not configured on the server.' },
      { status: 400 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const removeContent = body?.removeContent !== false;
    const summary = await findOrphanFirestoreUsers(adminApp);
    const adminDb = getAdminFirestore(adminApp);

    let removedUsers = 0;
    let removedRecords = 0;

    for (const orphan of summary.orphans) {
      const uid = orphan.id;

      await adminDb.collection('users').doc(uid).delete();
      await adminDb.collection('writerRequests').doc(uid).delete().catch(() => {});
      await adminDb.collection('statusUpdates').doc(`profile_note_${uid}`).delete().catch(() => {});
      removedUsers++;

      removedRecords += await deleteQueryDocs(
        adminDb,
        adminDb.collection('statusUpdates').where('authorId', '==', uid)
      );

      if (removeContent) {
        removedRecords += await deleteQueryDocs(
          adminDb,
          adminDb.collection('stories').where('author.id', '==', uid)
        );
        removedRecords += await deleteQueryDocs(
          adminDb,
          adminDb.collection('feedPosts').where('author.id', '==', uid)
        );
        removedRecords += await deleteQueryDocs(
          adminDb,
          adminDb.collection('comments').where('user.id', '==', uid)
        );
        removedRecords += await deleteQueryDocs(
          adminDb,
          adminDb.collection('annotations').where('userId', '==', uid)
        );
        removedRecords += await deleteQueryDocs(
          adminDb,
          adminDb.collection('notifications').where('userId', '==', uid)
        );
        removedRecords += await deleteQueryDocs(
          adminDb,
          adminDb.collection('notifications').where('actor.id', '==', uid)
        );
        removedRecords += await deleteQueryDocs(
          adminDb,
          adminDb.collection('announcements').where('author.id', '==', uid)
        );
        removedRecords += await deleteQueryDocs(
          adminDb,
          adminDb.collection('globalChatMessages').where('author.id', '==', uid)
        );
      }
    }

    return NextResponse.json({
      configured: true,
      removedUsers,
      removedRecords,
      activeAuthCount: summary.activeAuthCount,
    });
  } catch (err) {
    console.error('Failed to purge orphaned Firestore accounts:', err);
    return NextResponse.json(
      { error: 'Failed to clean up orphaned accounts.' },
      { status: 500 }
    );
  }
}
