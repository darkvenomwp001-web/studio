"use client"

// Inspired by react-hot-toast library
import * as React from "react"

import type {
  ToastActionElement,
  ToastProps,
} from "@/components/ui/toast"

const TOAST_LIMIT = 1
const TOAST_REMOVE_DELAY = 350
const DEFAULT_TOAST_DURATION = 3600

export type ToastVisualType = "notification" | "success" | "info" | "error"

type ToasterToast = ToastProps & {
  id: string
  title?: React.ReactNode
  description?: React.ReactNode
  action?: ToastActionElement
  image?: string
  icon?: React.ReactNode
  islandType?: ToastVisualType
  href?: string
}

const actionTypes = {
  ADD_TOAST: "ADD_TOAST",
  UPDATE_TOAST: "UPDATE_TOAST",
  DISMISS_TOAST: "DISMISS_TOAST",
  REMOVE_TOAST: "REMOVE_TOAST",
} as const

let count = 0

function genId() {
  count = (count + 1) % Number.MAX_SAFE_INTEGER
  return count.toString()
}

type ActionType = typeof actionTypes

type Action =
  | {
      type: ActionType["ADD_TOAST"]
      toast: ToasterToast
    }
  | {
      type: ActionType["UPDATE_TOAST"]
      toast: Partial<ToasterToast>
    }
  | {
      type: ActionType["DISMISS_TOAST"]
      toastId?: ToasterToast["id"]
    }
  | {
      type: ActionType["REMOVE_TOAST"]
      toastId?: ToasterToast["id"]
    }

interface State {
  toasts: ToasterToast[]
}

const toastTimeouts = new Map<string, ReturnType<typeof setTimeout>>()

const clearFromRemoveQueue = (toastId: string) => {
  const existing = toastTimeouts.get(toastId)
  if (existing) {
    clearTimeout(existing)
    toastTimeouts.delete(toastId)
  }
}

const addToRemoveQueue = (toastId: string) => {
  if (toastTimeouts.has(toastId)) {
    return
  }

  const timeout = setTimeout(() => {
    toastTimeouts.delete(toastId)
    dispatch({
      type: "REMOVE_TOAST",
      toastId: toastId,
    })
  }, TOAST_REMOVE_DELAY)

  toastTimeouts.set(toastId, timeout)
}

export const reducer = (state: State, action: Action): State => {
  switch (action.type) {
    case "ADD_TOAST": {
      // Clear pending removal timers for any previous toasts being replaced
      state.toasts.forEach((prev) => {
        if (prev.id !== action.toast.id) {
          clearFromRemoveQueue(prev.id)
        }
      })
      return {
        ...state,
        toasts: [action.toast],
      }
    }

    case "UPDATE_TOAST":
      return {
        ...state,
        toasts: state.toasts.map((t) =>
          t.id === action.toast.id ? { ...t, ...action.toast } : t
        ),
      }

    case "DISMISS_TOAST": {
      const { toastId } = action

      if (toastId) {
        addToRemoveQueue(toastId)
      } else {
        state.toasts.forEach((toast) => {
          addToRemoveQueue(toast.id)
        })
      }

      return {
        ...state,
        toasts: state.toasts.map((t) =>
          t.id === toastId || toastId === undefined
            ? {
                ...t,
                open: false,
              }
            : t
        ),
      }
    }
    case "REMOVE_TOAST":
      if (action.toastId === undefined) {
        toastTimeouts.forEach((timer) => clearTimeout(timer))
        toastTimeouts.clear()
        return {
          ...state,
          toasts: [],
        }
      }
      clearFromRemoveQueue(action.toastId)
      return {
        ...state,
        toasts: state.toasts.filter((t) => t.id !== action.toastId),
      }
  }
}

const listeners: Array<(state: State) => void> = []

let memoryState: State = { toasts: [] }
let lastFingerprint = ""
let lastToastTimestamp = 0

function buildFingerprint(props: Omit<ToasterToast, "id">) {
  const titleStr =
    typeof props.title === "string" || typeof props.title === "number"
      ? String(props.title)
      : ""
  const descStr =
    typeof props.description === "string" || typeof props.description === "number"
      ? String(props.description)
      : ""
  return `${titleStr}::${descStr}::${props.variant ?? "default"}::${props.islandType ?? "info"}`
}

function dispatch(action: Action) {
  memoryState = reducer(memoryState, action)
  listeners.forEach((listener) => {
    listener(memoryState)
  })
}

type Toast = Omit<ToasterToast, "id">

function toast({ ...props }: Toast) {
  const now = Date.now()
  const fingerprint = buildFingerprint(props)
  const currentActive = memoryState.toasts[0]

  // Prevent duplicate identical capsules triggered rapidly (double clicks / duplicate listeners)
  if (
    currentActive &&
    currentActive.open &&
    fingerprint !== "::default::info" &&
    fingerprint === lastFingerprint &&
    now - lastToastTimestamp < 900
  ) {
    return {
      id: currentActive.id,
      dismiss: () => dispatch({ type: "DISMISS_TOAST", toastId: currentActive.id }),
      update: (nextProps: ToasterToast) =>
        dispatch({ type: "UPDATE_TOAST", toast: { ...nextProps, id: currentActive.id } }),
    }
  }

  lastFingerprint = fingerprint
  lastToastTimestamp = now

  const id = genId()

  const update = (nextProps: ToasterToast) =>
    dispatch({
      type: "UPDATE_TOAST",
      toast: { ...nextProps, id },
    })
  const dismiss = () => dispatch({ type: "DISMISS_TOAST", toastId: id })

  dispatch({
    type: "ADD_TOAST",
    toast: {
      duration: DEFAULT_TOAST_DURATION,
      ...props,
      id,
      open: true,
      onOpenChange: (open) => {
        if (!open) dismiss()
      },
    },
  })

  return {
    id: id,
    dismiss,
    update,
  }
}

function useToast() {
  const [state, setState] = React.useState<State>(memoryState)

  React.useEffect(() => {
    listeners.push(setState)
    setState(memoryState)
    return () => {
      const index = listeners.indexOf(setState)
      if (index > -1) {
        listeners.splice(index, 1)
      }
    }
  }, [])

  return {
    ...state,
    toasts: state.toasts.slice(0, TOAST_LIMIT),
    toast,
    dismiss: (toastId?: string) => dispatch({ type: "DISMISS_TOAST", toastId }),
  }
}

export { useToast, toast }
