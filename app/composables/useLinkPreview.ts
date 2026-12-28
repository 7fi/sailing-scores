import type { LinkPreview } from '~~/shared/utils/linkPreview'

/**
 * How a link to this page looks in a message or a post: a title, a line of text and a picture. Whatever
 * makes the preview reads the page once and runs no scripts, so only the server adds it.
 */
export function useLinkPreview(preview: () => LinkPreview | null | undefined | false) {
  if (!import.meta.server) return
  const p = preview()
  if (!p) return
  const { origin } = useRequestURL()
  useSeoMeta({
    description: p.description,
    ogTitle: p.title,
    ogDescription: p.description,
    // Burgees are small, so they go next to the text and not across the top.
    ...(p.team ? { ogImage: `${origin}/burgees/${p.team.slug}`, ogImageAlt: `${p.team.schoolName} burgee`, twitterCard: 'summary' as const } : {}),
  })
}
