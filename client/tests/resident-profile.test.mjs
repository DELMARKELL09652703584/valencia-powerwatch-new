import assert from 'node:assert/strict'
import test from 'node:test'
import { saveResidentProfile } from '../src/lib/residentProfile.js'

function mockClient(result) {
  const calls = []
  return {
    calls,
    from(table) {
      calls.push(['table', table])
      return {
        update(changes) {
          calls.push(['update', changes])
          return {
            eq(column, value) {
              calls.push(['filter', column, value])
              return { select: () => ({ maybeSingle: async () => result }) }
            },
          }
        },
      }
    },
  }
}

test('saves only the specified resident profile', async () => {
  const client = mockClient({ data: { id: 'resident-1' }, error: null })
  await saveResidentProfile(client, 'resident-1', { contact_number: '09123456789', address: 'Lourdes' })
  assert.deepEqual(client.calls, [
    ['table', 'users'],
    ['update', { contact_number: '09123456789', address: 'Lourdes' }],
    ['filter', 'id', 'resident-1'],
  ])
})

test('does not report success when the profile row is missing or blocked', async () => {
  await assert.rejects(saveResidentProfile(mockClient({ data: null, error: null }), 'resident-1', { address: 'Lourdes' }), /could not be updated/)
  await assert.rejects(saveResidentProfile(mockClient({ data: null, error: new Error('permission denied') }), 'resident-1', { address: 'Lourdes' }), /permission denied/)
})
