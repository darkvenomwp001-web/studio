"use client"

import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"
import { Sparkles, Bell, CheckCircle2, AlertCircle } from "lucide-react"

export function Toaster() {
  const { toasts, dismiss } = useToast()
  const router = useRouter()
  const activeToasts = toasts.slice(0, 1)

  return (
    <ToastProvider duration={3600} swipeDirection="up">
      {activeToasts.map(function ({
        id,
        title,
        description,
        action,
        image,
        icon,
        islandType,
        href,
        className,
        ...props
      }) {
        const toastDuration = props.duration ?? 3600
        const isError = props.variant === "destructive" || islandType === "error"
        const isSuccess = islandType === "success"
        const isNotification = islandType === "notification"

        const auraToneClass = isError
          ? "from-rose-500/25 via-rose-400/5 to-transparent"
          : isSuccess
            ? "from-emerald-400/25 via-teal-400/5 to-transparent"
            : isNotification
              ? "from-sky-400/25 via-indigo-400/5 to-transparent"
              : "from-primary/25 via-sky-400/5 to-transparent"

        const orbToneClass = isError
          ? "bg-rose-500/20 text-rose-600 dark:text-rose-300 border-rose-400/40"
          : isSuccess
            ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border-emerald-400/40"
            : isNotification
              ? "bg-sky-500/20 text-sky-600 dark:text-sky-300 border-sky-400/40"
              : "bg-primary/20 text-primary border-primary/35 dark:bg-primary/25 dark:border-primary/40"

        const railToneClass = isError
          ? "bg-gradient-to-r from-rose-500/40 via-rose-400 to-rose-500/40"
          : isSuccess
            ? "bg-gradient-to-r from-emerald-500/40 via-teal-300 to-emerald-500/40"
            : isNotification
              ? "bg-gradient-to-r from-sky-500/40 via-indigo-300 to-sky-500/40"
              : "bg-gradient-to-r from-primary/30 via-primary to-primary/30"

        const renderVisualNode = () => {
          if (image) {
            return (
              <div className="relative h-9 w-9 shrink-0 rounded-full p-[1.5px] bg-gradient-to-b from-white/90 via-white/40 to-white/15 dark:from-white/45 dark:via-white/15 dark:to-white/5 shadow-[0_4px_12px_rgba(0,0,0,0.12)]">
                <Avatar className="h-full w-full bg-white/50 dark:bg-white/10 backdrop-blur-md">
                  <AvatarImage src={image} className="object-cover" />
                  <AvatarFallback className="bg-white/50 dark:bg-white/10 backdrop-blur-md text-slate-700 dark:text-white/80">
                    <Sparkles className="h-4 w-4" />
                  </AvatarFallback>
                </Avatar>
              </div>
            )
          }

          const IconNode = () => {
            if (icon) return <>{icon}</>
            if (isError) return <AlertCircle className="h-4 w-4" />
            if (isSuccess) return <CheckCircle2 className="h-4 w-4" />
            if (isNotification) return <Bell className="h-4 w-4" />
            return <Sparkles className="h-4 w-4" />
          }

          return (
            <div
              className={cn(
                "relative h-9 w-9 rounded-full border backdrop-blur-xl flex items-center justify-center shrink-0 overflow-hidden",
                "shadow-[inset_0_1px_1px_rgba(255,255,255,0.75),0_6px_14px_rgba(0,0,0,0.08)]",
                "after:pointer-events-none after:absolute after:inset-0 after:bg-gradient-to-br after:from-white/60 after:to-transparent dark:after:from-white/22",
                orbToneClass
              )}
            >
              <span className="relative z-10 flex items-center justify-center">
                <IconNode />
              </span>
            </div>
          )
        }

        return (
          <Toast
            key={id}
            {...props}
            duration={toastDuration}
            className={cn(
              href ? "cursor-pointer active:scale-[0.985] transition-transform" : "",
              className
            )}
            onClick={() => {
              if (href) {
                dismiss(id)
                router.push(href)
              }
            }}
          >
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute -left-4 -top-6 h-20 w-36 rounded-full bg-[radial-gradient(circle_at_center,var(--tw-gradient-stops))] blur-2xl opacity-90",
                auraToneClass
              )}
            />

            <div className="relative z-10 flex items-center gap-3 min-w-0 flex-1">
              {renderVisualNode()}
              <div className="flex flex-col min-w-0 flex-1 py-0.5 pr-1">
                {title && <ToastTitle className="truncate">{title}</ToastTitle>}
                {description && (
                  <ToastDescription className="line-clamp-2 mt-0.5">
                    {description}
                  </ToastDescription>
                )}
              </div>
            </div>

            <div
              className="relative z-10 flex items-center gap-1.5 shrink-0"
              onClick={(e) => {
                if (href) e.stopPropagation()
              }}
            >
              {href && !action && (
                <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-300/80 pr-0.5 hidden sm:inline">
                  Open
                </span>
              )}
              {action}
              <ToastClose />
            </div>

            {props.open !== false && (
              <span
                key={`rail-${id}`}
                aria-hidden="true"
                style={{ animationDuration: `${toastDuration}ms` }}
                className={cn(
                  "pointer-events-none absolute inset-x-7 bottom-0 h-[2px] origin-left rounded-full opacity-80 motion-safe:animate-capsule-shrink group-hover:[animation-play-state:paused]",
                  railToneClass
                )}
              />
            )}
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
