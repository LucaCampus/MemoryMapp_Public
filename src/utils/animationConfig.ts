/**
 * Framer Motion Animation Configuration
 * Centralized spring configurations, easing functions, and timing presets
 * Optimized for 60fps performance and snappy interactions
 */

// Spring configurations for different interaction types
export const SPRING_CONFIG = {
  // Tight, snappy interactions (card entrances, quick transitions)
  snappy: {
    type: 'spring' as const,
    stiffness: 380,
    damping: 28,
    mass: 1,
  },

  // Smooth, natural interactions (stack opening, pile focus)
  smooth: {
    type: 'spring' as const,
    stiffness: 280,
    damping: 22,
    mass: 1,
  },

  // Bouncy, playful interactions (entrance animations)
  bouncy: {
    type: 'spring' as const,
    stiffness: 320,
    damping: 16,
    mass: 1,
  },

  // Gentle, controlled interactions (mobile, slower devices)
  gentle: {
    type: 'spring' as const,
    stiffness: 180,
    damping: 26,
    mass: 1,
  },

  // Momentum-based panning feel
  momentum: {
    type: 'spring' as const,
    stiffness: 150,
    damping: 20,
    mass: 1,
  },
} as const

// Easing functions for tween animations (cubic-bezier format)
export const EASING = {
  // Smooth entrance/exit
  easeIn: [0.25, 0.46, 0.45, 0.94] as [number, number, number, number],
  easeOut: [0.33, 0.66, 0.66, 1] as [number, number, number, number],
  easeInOut: [0.42, 0, 0.58, 1] as [number, number, number, number],

  // Snappy easing for button interactions
  snappy: [0.34, 1.56, 0.64, 1] as [number, number, number, number],
} as const

// Timing durations (in milliseconds) - all under 500ms for snappy feel
export const DURATIONS = {
  // Very fast interactions
  instant: 150,
  // Button/hover states
  button: 160,
  // Card animations
  cardFlip: 280,
  // Stack fan-out/in
  stackExpand: 220,
  // Lightbox entrance
  lightboxEntrance: 240,
  // Map focus transition
  mapFocus: 420,
  // Page transitions
  pageTransition: 300,
  // Hover state
  hoverState: 140,
  // Focus underline/indicator
  focusIndicator: 200,
} as const

// Responsive timing configurations
export const getResponsiveTiming = (isMobileMode: boolean) => ({
  stackTransition: isMobileMode
    ? { ...SPRING_CONFIG.gentle, duration: 0.2 }
    : SPRING_CONFIG.smooth,
  cardDelay: isMobileMode ? 0 : 0.02,
  stackFanout: isMobileMode ? DURATIONS.stackExpand * 1.2 : DURATIONS.stackExpand,
})

// Stagger configurations for group animations
export const STAGGER = {
  // Cards loading into view
  cardLoad: {
    container: {
      staggerChildren: 0.015,
      delayChildren: 0,
    },
    item: {
      variants: {
        hidden: { opacity: 0, scale: 0.92 },
        visible: { opacity: 1, scale: 1 },
      },
    },
  },

  // Pile expansion
  pileExpand: {
    container: {
      staggerChildren: 0.012,
      delayChildren: 0.05,
    },
    item: {
      variants: {
        hidden: { opacity: 0, scale: 0.9 },
        visible: { opacity: 1, scale: 1 },
      },
    },
  },
}

// Hover effect scale presets
export const HOVER_SCALES = {
  subtle: 1.02,
  mild: 1.05,
  moderate: 1.08,
  strong: 1.12,
} as const

// Shadow elevation presets (optimized for the MapMemory color palette)
export const SHADOW_ELEVATIONS = {
  none: '0 0 0 rgba(0,0,0,0)',
  subtle: '0 4px 12px rgba(227, 170, 188, 0.12)',
  medium: '0 8px 20px rgba(227, 170, 188, 0.16)',
  elevated: '0 14px 34px rgba(227, 170, 188, 0.22)',
  lightbox: '0 30px 80px rgba(227, 170, 188, 0.28)',
} as const
