import { getSessionUserId, requireSupabaseClient as requireClient } from './supabase'

export async function submitFeedback({ reportReference, rating, message }) {
  const client = requireClient()
  const userId = await getSessionUserId(client)
  if (!userId) throw new Error('You need to sign in again.')

  const score = Number(rating)
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    throw new Error('Choose a rating from 1 to 5.')
  }

  const { data, error } = await client
    .from('feedback')
    .insert({
      user_id: userId,
      report_reference: reportReference || null,
      rating: score,
      message: (message || '').trim() || null,
    })
    .select('id')
    .single()

  if (error) throw error
  return data
}
