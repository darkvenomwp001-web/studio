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

        const orbToneClass = isError
          ? "bg-red-500/15 text-red-600 dark:text-red-400 border-red-400/35"
          : isSuccess
            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-400/35"
            : isNotification
              ? "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-400/35"
              : "bg-primary/15 text-primary border-primary/25 dark:bg-primary/20 dark:border-primary/35"

        const railToneClass = isError
          ? "bg-red-500/65 dark:bg-red-400/65"
          : isSuccess
            ? "bg-emerald-500/65 dark:bg-emerald-400/65"
            : isNotification
              ? "bg-sky-500/65 dark:bg-sky-400/65"
              : "bg-primary/55 dark:bg-primary/65"

        const renderVisualNode = () => {
          if (image) {
            return (
              <div className="relative h-9 w-9 shrink-0 rounded-full p-[1.5px] bg-gradient-to-b from-white/80 to-white/20 dark:from-white/30 dark:to-white/5 shadow-sm">
                <Avatar className="h-full w-full bg-white/40 dark:bg-white/10 backdrop-blur-md">
                  <AvatarImage src={image} className="object-cover" />
                  <AvatarFallback className="bg-white/40 dark:bg-white/10 backdrop-blur-md text-slate-700 dark:text-white/80">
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
                "relative h-9 w-9 rounded-full border backdrop-blur-md flex items-center justify-center shrink-0 overflow-hidden",
                "shadow-[inset_0_1px_1px_rgba(255,255,255,0.65),0_4px_10px_rgba(0,0,0,0.06)]",
                "after:pointer-events-none after:absolute after:inset-0 after:bg-gradient-to-br after:from-white/55 after:to-transparent dark:after:from-white/20",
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
            className={cn(href ? "cursor-pointer" : "", className)}
            onClick={() => {
              if (href) {
                dismiss(id)
                router.push(href)
              }
            }}
          >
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
              {action}
              <ToastClose />
            </div>

            {props.open !== false && (
              <span
                key={`rail-${id}`}
                aria-hidden="true"
                style={{ animationDuration: `${toastDuration}ms` }}
                className={cn(
                  "pointer-events-none absolute inset-x-5 bottom-0 h-[2px] origin-left rounded-full opacity-75 motion-safe:animate-capsule-shrink group-hover:[animation-play-state:paused]",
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
