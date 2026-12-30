import { NextRequest, NextResponse } from 'next/server';
import {
  DEFAULT_WRITER_APPLICATION_CONFIG,
  WRITER_EXPERIENCE_OPTIONS,
  WRITER_GENRE_OPTIONS,
} from '@/lib/writer-application';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';
import { requireBotCheckPass } from '@/lib/bot-check-server';

const FORMS_API_BASE = 'https://forms.googleapis.com/v1/forms';

function getBearerHeader(req: NextRequest): string | null {
  const authHeader = req.headers.get('Authorization') || req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  return token ? `Bearer ${token}` : null;
}

function extractGoogleApiError(payload: any, fallback: string): string {
  const raw = payload?.error?.message || payload?.message || '';
  if (/has not been used in project|is disabled/i.test(raw)) {
    return 'Google Forms API (forms.googleapis.com) is not enabled in the Google Cloud project yet. Enable "Google Forms API" in Google Cloud Console and try again.';
  }
  if (/insufficient authentication scopes|insufficient permission/i.test(raw)) {
    return 'Google Forms permissions were not granted. Disconnect and reconnect Google Forms, and allow Forms access on the Google prompt.';
  }
  return raw || fallback;
}

function buildWriterFormRequests(rawConfig: any) {
  const heading =
    typeof rawConfig?.heading === 'string' && rawConfig.heading.trim()
      ? rawConfig.heading.trim().slice(0, 120)
      : 'DVHIDEOUT Writer Application';
  const baseDescription =
    typeof rawConfig?.description === 'string' && rawConfig.description.trim()
      ? rawConfig.description.trim().slice(0, 500)
      : DEFAULT_WRITER_APPLICATION_CONFIG.description;
  const guidelines =
    typeof rawConfig?.guidelines === 'string' && rawConfig.guidelines.trim()
      ? rawConfig.guidelines.trim().slice(0, 900)
      : DEFAULT_WRITER_APPLICATION_CONFIG.guidelines;

  const fullDescription = [
    baseDescription,
    '',
    'Submission Guidelines:',
    guidelines,
    '',
    'Note: Enter your exact DVHIDEOUT @username so the owner can approve your account quickly.',
  ].join('\n');

  const items: Array<Record<string, any>> = [
    {
      title: 'DVHIDEOUT Username (e.g., @yourhandle)',
      description: 'Copy this directly from your DVHIDEOUT Profile page so we approve the right account.',
      questionItem: {
        question: {
          required: true,
          textQuestion: { paragraph: false },
        },
      },
    },
    {
      title: 'DVHIDEOUT Account Email',
      description: 'The email address linked to your DVHIDEOUT account.',
      questionItem: {
        question: {
          required: true,
          textQuestion: { paragraph: false },
        },
      },
    },
    {
      title: 'Author / Pen Name',
      description: 'How readers will know you across stories and chapters.',
      questionItem: {
        question: {
          required: true,
          textQuestion: { paragraph: false },
        },
      },
    },
    {
      title: 'Writing Experience Level',
      questionItem: {
        question: {
          required: true,
          choiceQuestion: {
            type: 'RADIO',
            options: WRITER_EXPERIENCE_OPTIONS.map((value) => ({ value })),
            shuffle: false,
          },
        },
      },
    },
    {
      title: 'Primary Genres (select up to 3)',
      questionItem: {
        question: {
          required: true,
          choiceQuestion: {
            type: 'CHECKBOX',
            options: WRITER_GENRE_OPTIONS.map((value) => ({ value })),
            shuffle: false,
          },
        },
      },
    },
    {
      title: 'Planned Story Concept & Synopsis',
      description: 'Summarize the first story you plan to publish on DVHIDEOUT.',
      questionItem: {
        question: {
          required: true,
          textQuestion: { paragraph: true },
        },
      },
    },
  ];

  const customQuestions = Array.isArray(rawConfig?.questions) && rawConfig.questions.length > 0
    ? rawConfig.questions
    : DEFAULT_WRITER_APPLICATION_CONFIG.questions;

  customQuestions.forEach((q: any) => {
    const label = typeof q?.label === 'string' ? q.label.trim().slice(0, 220) : '';
    if (!label) return;
    items.push({
      title: label,
      description: typeof q?.placeholder === 'string' ? q.placeholder.trim().slice(0, 220) : undefined,
      questionItem: {
        question: {
          required: q?.required !== false,
          textQuestion: { paragraph: q?.type !== 'short_text' },
        },
      },
    });
  });

  const requireSample = rawConfig?.requireSample !== false;
  if (requireSample) {
    const minWords =
      typeof rawConfig?.minSampleWords === 'number' && Number.isFinite(rawConfig.minSampleWords)
        ? Math.max(0, Math.min(500, Math.round(rawConfig.minSampleWords)))
        : 20;
    const samplePrompt =
      typeof rawConfig?.samplePrompt === 'string' && rawConfig.samplePrompt.trim()
        ? rawConfig.samplePrompt.trim().slice(0, 240)
        : DEFAULT_WRITER_APPLICATION_CONFIG.samplePrompt;
    items.push({
      title: `${samplePrompt}${minWords > 0 ? ` (minimum ~${minWords} words)` : ''}`,
      description: 'Paste an original opening scene or excerpt showcasing your writing voice.',
      questionItem: {
        question: {
          required: true,
          textQuestion: { paragraph: true },
        },
      },
    });
  }

  return [
    {
      updateFormInfo: {
        info: {
          title: heading,
          description: fullDescription,
        },
        updateMask: 'title,description',
      },
    },
    ...items.map((item, index) => ({
      createItem: {
        item,
        location: { index },
      },
    })),
  ];
}

export async function POST(req: NextRequest) {
  const botBlock = requireBotCheckPass(req);
  if (botBlock) return botBlock;

  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`gforms:post:${ip}`, 20, 60 * 1000);
  if (!ipLimit.allowed) {
    return rateLimitResponse(ipLimit.retryAfterSec);
  }
  const bearer = getBearerHeader(req);
  if (!bearer) {
    return NextResponse.json({ error: 'Missing Google authorization token.' }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (body?.action !== 'create') {
    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  }

  const formTitle =
    typeof body?.config?.heading === 'string' && body.config.heading.trim()
      ? `DVHIDEOUT — ${body.config.heading.trim().slice(0, 90)}`
      : 'DVHIDEOUT — Writer Access Application';

  try {
    // 1. Create the Google Form shell
    const createRes = await fetch(FORMS_API_BASE, {
      method: 'POST',
      headers: {
        Authorization: bearer,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        info: {
          title: formTitle,
          documentTitle: formTitle,
        },
      }),
    });

    const createData = await createRes.json().catch(() => ({}));
    if (!createRes.ok) {
      return NextResponse.json(
        { error: extractGoogleApiError(createData, 'Failed to create Google Form.') },
        { status: createRes.status }
      );
    }

    const formId = createData?.formId as string | undefined;
    if (!formId) {
      return NextResponse.json({ error: 'Google Forms API did not return a form ID.' }, { status: 502 });
    }

    // 2. Populate form description, guidelines, and all writer application fields
    const safeFormId = encodeURIComponent(formId.trim());
    const requests = buildWriterFormRequests(body?.config);
    const updateRes = await fetch(`${FORMS_API_BASE}/${safeFormId}:batchUpdate`, {
      method: 'POST',
      headers: {
        Authorization: bearer,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        includeFormInResponse: true,
        requests,
      }),
    });

    const updateData = await updateRes.json().catch(() => ({}));
    if (!updateRes.ok) {
      return NextResponse.json(
        {
          error: extractGoogleApiError(updateData, 'Form was created, but adding questions failed.'),
          formId,
        },
        { status: updateRes.status }
      );
    }

    const responderUri =
      updateData?.form?.responderUri ||
      createData?.responderUri ||
      `https://docs.google.com/forms/d/${safeFormId}/viewform`;
    const editUrl = `https://docs.google.com/forms/d/${safeFormId}/edit`;

    return NextResponse.json({
      formId,
      responderUri,
      editUrl,
      title: updateData?.form?.info?.title || formTitle,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Unexpected error communicating with Google Forms API.' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const botBlock = requireBotCheckPass(req);
  if (botBlock) return botBlock;

  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`gforms:get:${ip}`, 30, 60 * 1000);
  if (!ipLimit.allowed) {
    return rateLimitResponse(ipLimit.retryAfterSec);
  }
  const bearer = getBearerHeader(req);
  if (!bearer) {
    return NextResponse.json({ error: 'Missing Google authorization token.' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const rawFormId = (searchParams.get('formId') || '').trim();
  if (!rawFormId || !/^[a-zA-Z0-9_-]+$/.test(rawFormId)) {
    return NextResponse.json({ error: 'Valid Google Form ID is required.' }, { status: 400 });
  }

  const safeFormId = encodeURIComponent(rawFormId);

  try {
    const [formRes, responsesRes] = await Promise.all([
      fetch(`${FORMS_API_BASE}/${safeFormId}`, {
        headers: { Authorization: bearer },
      }),
      fetch(`${FORMS_API_BASE}/${safeFormId}/responses`, {
        headers: { Authorization: bearer },
      }),
    ]);

    const formData = await formRes.json().catch(() => ({}));
    if (!formRes.ok) {
      return NextResponse.json(
        { error: extractGoogleApiError(formData, 'Could not fetch Google Form details.') },
        { status: formRes.status }
      );
    }

    const responsesData = await responsesRes.json().catch(() => ({}));
    if (!responsesRes.ok) {
      return NextResponse.json(
        { error: extractGoogleApiError(responsesData, 'Could not fetch Google Form responses.') },
        { status: responsesRes.status }
      );
    }

    const questionTitleMap = new Map<string, string>();
    const questionOrder: string[] = [];
    if (Array.isArray(formData?.items)) {
      formData.items.forEach((item: any) => {
        const qId = item?.questionItem?.question?.questionId;
        if (qId) {
          questionTitleMap.set(qId, item?.title || 'Question');
          questionOrder.push(qId);
        }
      });
    }

    const rawResponses = Array.isArray(responsesData?.responses) ? responsesData.responses : [];
    const responses = rawResponses
      .map((resp: any) => {
        const answerEntries = resp?.answers && typeof resp.answers === 'object' ? resp.answers : {};
        const orderedIds = [
          ...questionOrder.filter((id) => id in answerEntries),
          ...Object.keys(answerEntries).filter((id) => !questionOrder.includes(id)),
        ];
        const answers = orderedIds.map((qId) => {
          const textAnswers = answerEntries[qId]?.textAnswers?.answers;
          const value = Array.isArray(textAnswers)
            ? textAnswers.map((a: any) => a?.value || '').filter(Boolean).join(', ')
            : '';
          return {
            questionId: qId,
            questionTitle: questionTitleMap.get(qId) || 'Question',
            value,
          };
        });

        return {
          responseId: resp?.responseId || '',
          createTime: resp?.createTime || '',
          lastSubmittedTime: resp?.lastSubmittedTime || resp?.createTime || '',
          respondentEmail: resp?.respondentEmail || undefined,
          answers,
        };
      })
      .sort((a: any, b: any) => {
        const tA = new Date(a.lastSubmittedTime || 0).getTime();
        const tB = new Date(b.lastSubmittedTime || 0).getTime();
        return tB - tA;
      });

    return NextResponse.json({
      formId: rawFormId,
      title: formData?.info?.title || 'DVHIDEOUT Writer Application',
      responderUri: formData?.responderUri || '',
      responses,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Unexpected error fetching Google Form responses.' },
      { status: 500 }
    );
  }
}
