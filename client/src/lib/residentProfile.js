// A successful Auth metadata update does not imply that the public profile row
// was updated. Require a returned row so RLS failures cannot look like success.
export async function saveResidentProfile(client, userId, changes) {
  const { data, error } = await client
    .from('users')
    .update(changes)
    .eq('id', userId)
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('Profile record could not be updated.')
}
