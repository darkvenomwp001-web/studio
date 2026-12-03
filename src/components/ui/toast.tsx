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
    "group pointer-events-auto relative flex w-full sm:w-auto sm:min-w-[260px] max-w-md items-center justify-between gap-2.5 overflow-hidden",
    "rounded-[28px] border px-2.5 py-2 pr-2.5 backdrop-blur-2xl backdrop-saturate-150 transition-all duration-300 ease-morphic transform-gpu",
    "before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-gradient-to-b before:from-white/45 before:via-white/[0.06] before:to-transparent dark:before:from-white/[0.14] dark:before:via-white/[0.02] dark:before:to-transparent",
    "data-[swipe=cancel]:translate-y-0 data-[swipe=end]:-translate-y-4 data-[swipe=move]:translate-y-[var(--radix-toast-swipe-move-y)] data-[swipe=move]:transition-none",
    "data-[state=open]:animate-in data-[state=closed]:animate-out data-[swipe=end]:animate-out",
    "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
    "data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
    "data-[state=open]:slide-in-from-top-6 data-[state=closed]:slide-out-to-top-4",
  ].join(" "),
  {
    variants: {
      variant: {
        default:
          "bg-white/75 text-slate-900 border-white/75 ring-1 ring-black/[0.06] shadow-[0_18px_40px_-10px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] dark:bg-zinc-950/65 dark:text-white dark:border-white/15 dark:ring-1 dark:ring-white/[0.08] dark:shadow-[0_22px_52px_-12px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.15)]",
        destructive:
          "destructive bg-red-50/85 text-red-950 border-red-300/70 ring-1 ring-red-500/15 shadow-[0_18px_40px_-10px_rgba(220,38,38,0.2),inset_0_1px_0_rgba(255,255,255,0.85)] dark:bg-red-950/65 dark:text-red-50 dark:border-red-400/30 dark:ring-1 dark:ring-red-400/15 dark:shadow-[0_22px_52px_-12px_rgba(127,29,29,0.55),inset_0_1px_0_rgba(255,255,255,0.12)]",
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
      "relative z-10 inline-flex h-8 shrink-0 items-center justify-center rounded-full border border-slate-900/10 dark:border-white/20 bg-white/60 dark:bg-white/10 backdrop-blur-md px-3.5 text-xs font-semibold text-slate-900 dark:text-white transition-colors hover:bg-white/90 dark:hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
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
      "relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/[0.04] dark:bg-white/[0.08] text-slate-500 dark:text-white/60 hover:bg-black/[0.08] dark:hover:bg-white/[0.16] hover:text-slate-900 dark:hover:text-white transition-colors focus:outline-none focus:ring-2 focus:ring-ring",
      className
    )}
    toast-close=""
    aria-label="Dismiss notification"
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
      "text-[13px] font-semibold tracking-tight leading-snug text-slate-900 dark:text-white group-[.destructive]:text-red-950 dark:group-[.destructive]:text-red-50",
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
      "text-xs font-normal leading-snug text-slate-600 dark:text-zinc-300 group-[.destructive]:text-red-800 dark:group-[.destructive]:text-red-200/90",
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
