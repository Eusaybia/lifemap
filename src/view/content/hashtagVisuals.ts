import type { AuraSpec } from '../aura/AuraModel'

export interface Hashtag {
  id: string
  label: string
  color: string
  aura?: AuraSpec
}

const PRIVATE_TAG_ID = 'tag:private'
const PRIVATE_TAG_NAME = 'private'

// ============================================================================
// Hashtag Colors
// ============================================================================

export const DEFAULT_HASHTAG_COLOR = '#3b82f6'

const HASHTAG_COLORS = [
  DEFAULT_HASHTAG_COLOR, // blue
  '#10b981', // green
  '#f59e0b', // amber
  '#ef4444', // red
  '#8b5cf6', // purple
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#f97316', // orange
]

export const getColorForHashtag = (tag: string): string => {
  // Generate consistent color based on tag name
  let hash = 0
  for (let i = 0; i < tag.length; i++) {
    hash = tag.charCodeAt(i) + ((hash << 5) - hash)
  }
  return HASHTAG_COLORS[Math.abs(hash) % HASHTAG_COLORS.length]
}

// ============================================================================
// Popular Hashtags Database
// ============================================================================

export const POPULAR_HASHTAGS: Hashtag[] = [
  // Special Aura tags (trigger visual effects - see Aura.tsx)
  // Shortcuts: !!! for important, \/ for complete, fff for focus
  { id: 'tag:focus', label: '☀️ focus', color: '#ffb700' },
  { id: 'tag:very-important', label: '🌟 very important', color: '#fbbf24' },
  { id: 'tag:important', label: '⭐️ important', color: '#f59e0b' },
  {
    id: 'tag:not-a-priority',
    label: '🌑 not-a-priority',
    color: '#3d4352',
    aura: {
      color: '#2f3645',
      luminance: 120,
      size: 24,
    },
  },
  { id: 'tag:complete', label: '✅ complete', color: '#10b981' },
  { id: 'tag:unimportant', label: '🌫️ unimportant', color: '#6b7280' },
  { id: PRIVATE_TAG_ID, label: PRIVATE_TAG_NAME, color: '#111827' },

  // Productivity
  { id: 'tag:todo', label: 'todo', color: '#ef4444' },
  { id: 'tag:done', label: 'done', color: '#10b981' },
  { id: 'tag:active', label: 'active', color: '#3b82f6' },
  { id: 'tag:inactive', label: 'inactive', color: '#737982' },
  { id: 'tag:inprogress', label: 'inprogress', color: '#f59e0b' },
  { id: 'tag:blocked', label: 'blocked', color: '#ef4444' },
  { id: 'tag:review', label: 'review', color: '#8b5cf6' },

  // Priority
  { id: 'tag:urgent', label: 'urgent', color: '#ef4444' },
  { id: 'tag:later', label: 'later', color: '#6b7280' },

  // Categories
  { id: 'tag:work', label: 'work', color: '#3b82f6' },
  { id: 'tag:personal', label: 'personal', color: '#ec4899' },
  { id: 'tag:health', label: 'health', color: '#8b5e3c' },
  { id: 'tag:finance', label: 'finance', color: '#f59e0b' },
  { id: 'tag:learning', label: 'learning', color: '#10b981' },
  { id: 'tag:project', label: 'project', color: '#06b6d4' },
  { id: 'tag:meeting', label: 'meeting', color: '#3b82f6' },
  { id: 'tag:idea', label: 'idea', color: '#f97316' },
  { id: 'tag:note', label: 'note', color: '#6b7280' },
  { id: 'tag:question', label: 'question', color: '#8b5cf6' },
  { id: 'tag:research', label: 'research', color: '#06b6d4' },
  { id: 'tag:bug', label: 'bug', color: '#ef4444' },
  { id: 'tag:feature', label: 'feature', color: '#10b981' },

  // Google Calendar event color labels
  { id: 'tag:peacock', label: 'peacock', color: '#a4bdfc' },
  { id: 'tag:sage', label: 'sage', color: '#7ae7bf' },
  { id: 'tag:grape', label: 'grape', color: '#dbadff' },
  { id: 'tag:flamingo', label: 'flamingo', color: '#ff887c' },
  { id: 'tag:banana', label: 'banana', color: '#fbd75b' },
  { id: 'tag:tangerine', label: 'tangerine', color: '#ffb878' },
  { id: 'tag:lavender', label: 'lavender', color: '#46d6db' },
  { id: 'tag:graphite', label: 'graphite', color: '#e1e1e1' },
  { id: 'tag:blueberry', label: 'blueberry', color: '#5484ed' },
  { id: 'tag:basil', label: 'basil', color: '#51b749' },
  { id: 'tag:tomato', label: 'tomato', color: '#dc2127' },
]
