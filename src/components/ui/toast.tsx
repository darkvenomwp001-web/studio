"use client"

import * as React from "react"
import * as ToastPrimitives from "@radix-ui/react-toast"
import { cva, type VariantProps } from "class-variance-authority"
import { X } from "lucide-react"

import { cn } from "@/lib/utils"

const ToastProvider = ToastPrimitives.Provider

const ToastViewport = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Viewport>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Viewport>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Viewport
    ref={ref}
    className={cn(
      "fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[200] flex flex-col items-center gap-2 w-[calc(100vw-1.5rem)] sm:w-auto max-w-md pointer-events-none",
      className
    )}
    {...props}
  />
))
ToastViewport.displayName = ToastPrimitives.Viewport.displayName

const toastVariants = cva(
  [
    "group pointer-events-auto relative flex w-full sm:w-auto sm:min-w-[260px] max-w-[min(92vw,420px)] items-center justify-between gap-3 overflow-hidden",
    "rounded-full border px-2.5 py-2 pr-3 backdrop-blur-2xl backdrop-saturate-200 transform-gpu will-change-[transform,opacity,filter]",
    "before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-[linear-gradient(180deg,rgba(255,255,255,0.58)_0%,rgba(255,255,255,0.12)_42%,rgba(255,255,255,0)_100%)] dark:before:bg-[linear-gradient(180deg,rgba(255,255,255,0.18)_0%,rgba(255,255,255,0.04)_42%,rgba(255,255,255,0)_100%)]",
    "after:pointer-events-none after:absolute after:inset-x-5 after:top-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-white/90 after:to-transparent dark:after:via-white/45",
    "data-[swipe=move]:translate-y-[var(--radix-toast-swipe-move-y)] data-[swipe=move]:transition-none",
    "data-[swipe=cancel]:translate-y-0 data-[swipe=cancel]:transition-transform data-[swipe=cancel]:duration-200",
    "data-[state=open]:animate-capsule-in",
    "data-[state=closed]:animate-capsule-out data-[swipe=end]:animate-capsule-out",
  ].join(" "),
  {
    variants: {
      variant: {
        default:
          "bg-white/[0.68] text-slate-950 border-white/80 ring-1 ring-black/[0.06] shadow-[0_22px_50px_-14px_rgba(15,23,42,0.22),0_4px_14px_-4px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95),inset_0_-1px_1px_rgba(255,255,255,0.35)] dark:bg-[#0d0f14]/[0.76] dark:text-white dark:border-white/[0.18] dark:ring-1 dark:ring-white/[0.08] dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.78),0_6px_18px_-4px_rgba(0,0,0,0.45),inset_0_1px_1px_rgba(255,255,255,0.22),inset_0_-1px_1px_rgba(255,255,255,0.06)]",
        destructive:
          "destructive bg-rose-50/[0.84] text-rose-950 border-rose-300/75 ring-1 ring-rose-500/15 shadow-[0_22px_50px_-14px_rgba(225,29,72,0.25),inset_0_1px_1px_rgba(255,255,255,0.9)] dark:bg-[#220a11]/[0.82] dark:text-rose-50 dark:border-rose-400/35 dark:ring-1 dark:ring-rose-400/20 dark:shadow-[0_24px_60px_-12px_rgba(136,19,55,0.6),inset_0_1px_1px_rgba(255,255,255,0.16)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

const Toast = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Root> &
    VariantProps<typeof toastVariants>
>(({ className, variant, ...props }, ref) => {
  return (
    <ToastPrimitives.Root
      ref={ref}
      className={cn(toastVariants({ variant }), className)}
      {...props}
    />
  )
})
Toast.displayName = ToastPrimitives.Root.displayName

const ToastAction = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Action>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Action>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Action
    ref={ref}
    className={cn(
      "relative z-10 inline-flex h-8 shrink-0 items-center justify-center rounded-full border border-slate-900/10 dark:border-white/20 bg-white/70 dark:bg-white/[0.12] backdrop-blur-xl px-3.5 text-xs font-semibold text-slate-900 dark:text-white transition-all hover:bg-white dark:hover:bg-white/[0.22] active:scale-95 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
      className
    )}
    {...props}
  />
))
ToastAction.displayName = ToastPrimitives.Action.displayName

const ToastClose = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Close>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Close>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Close
    ref={ref}
    className={cn(
      "relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-slate-600 dark:text-white/70 hover:bg-black/[0.12] dark:hover:bg-white/[0.2] hover:text-slate-950 dark:hover:text-white transition-colors focus:outline-none focus:ring-2 focus:ring-ring",
      className
    )}
    toast-close=""
    aria-label="Close"
    {...props}
  >
    <X className="h-3.5 w-3.5" />
  </ToastPrimitives.Close>
))
ToastClose.displayName = ToastPrimitives.Close.displayName

const ToastTitle = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Title>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Title>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Title
    ref={ref}
    className={cn(
      "text-[13px] font-semibold tracking-[-0.01em] leading-tight text-slate-950 dark:text-white group-[.destructive]:text-rose-950 dark:group-[.destructive]:text-rose-50",
      className
    )}
    {...props}
  />
))
ToastTitle.displayName = ToastPrimitives.Title.displayName

const ToastDescription = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Description>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Description>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Description
    ref={ref}
    className={cn(
      "text-[12px] font-normal leading-snug text-slate-700/90 dark:text-zinc-200/85 group-[.destructive]:text-rose-800 dark:group-[.destructive]:text-rose-100/90",
      className
    )}
    {...props}
  />
))
ToastDescription.displayName = ToastPrimitives.Description.displayName

type ToastProps = React.ComponentPropsWithoutRef<typeof Toast>

type ToastActionElement = React.ReactElement<typeof ToastAction>

export {
  type ToastProps,
  type ToastActionElement,
  ToastProvider,
  ToastViewport,
  Toast,
  ToastTitle,
  ToastDescription,
  ToastClose,
  ToastAction,
}
