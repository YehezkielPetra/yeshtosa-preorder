export const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const MOTION_DURATION = {
  feedback: 0.16,
  popover: 0.2,
  enter: 0.3,
} as const;

export const PRESS_TAP = {
  scale: 0.97,
  transition: { duration: 0.12, ease: EASE_OUT_EXPO },
};

export const FADE_RISE_ITEM = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION_DURATION.enter, ease: EASE_OUT_EXPO },
  },
};
