import { test, expect } from '@playwright/test'
import { freshApp, state } from './helpers.js'

const card = page => page.locator('.card', { has: page.getByRole('heading', { name: 'Routines' }) })

// Routines used here, added the way a user pastes one in.
const MOBILITY = { name: 'Mobility', perWeek: 5, steps: [
  { name: 'Supported heel sit', kind: 'hold', sets: 3, seconds: 30, quick: true },
  { name: 'Standing tib stretch', kind: 'hold', sides: 2, seconds: 30 },
  { name: 'Couch stretch', kind: 'hold', sides: 2, seconds: 45, dose: '45–60 s / side', quick: true },
  { name: '90/90 hip switches', kind: 'reps', sides: 2, reps: 8 },
  { name: 'Wall slides + chin tucks', kind: 'reps', reps: 10, quick: true }
] }
const LOWER = { name: 'Lower strength', perWeek: 2, rounds: 2, steps: [
  { name: 'Spanish squat', kind: 'hold', sets: 3, seconds: 30 },
  { name: 'Peterson step-up', kind: 'reps', sides: 2, reps: 12 },
  { name: 'Tib raises', kind: 'reps', reps: 20 }
] }

async function addRoutine(page, routine) {
  await page.goto('/settings')
  await card(page).getByRole('button', { name: 'Paste JSON' }).click()
  const paste = page.getByRole('dialog', { name: 'Paste routine JSON' })
  await paste.locator('textarea').fill(JSON.stringify(routine))
  await paste.getByRole('button', { name: 'Add routine' }).click()
  await expect(paste).toBeHidden()
}

test('add a routine and tick it off on Today', async ({ page }) => {
  await freshApp(page, '/settings')
  await addRoutine(page, MOBILITY)
  await expect(card(page).locator('.ed-ex')).toHaveText(/Mobility5 steps · ~\d+ min · 5× a week/)

  await page.getByRole('link', { name: 'Today' }).click()
  await expect(card(page).locator('.rw-count')).toHaveText('0/5 this week')
  await card(page).getByRole('button', { name: 'Mark Mobility done today' }).click()
  await expect(card(page).locator('.rw-count')).toHaveText('1/5 this week')
  await expect(card(page).locator('.rw-dot.today')).toHaveClass(/done/)

  page.once('dialog', d => d.accept())
  await card(page).getByRole('button', { name: 'Untick Mobility' }).click()
  await expect(card(page).locator('.rw-count')).toHaveText('0/5 this week')
  const S = await state(page)
  expect(S.routineLogs.filter(l => !l.deleted)).toHaveLength(0)
})

test('the guided timer runs the quick version and logs it', async ({ page }) => {
  await page.clock.install()
  await freshApp(page, '/settings')
  await addRoutine(page, MOBILITY)
  await page.getByRole('link', { name: 'Today' }).click()
  await card(page).getByRole('button', { name: 'Start Mobility' }).click()

  await page.getByRole('radio', { name: /^Quick/ }).click()
  await expect(page.locator('.rt-step')).toHaveCount(3)
  await page.getByRole('button', { name: 'Start quick version' }).click()

  // heel sit: 10 s to get ready, then 3 × 30 s with a 5 s switch between sets
  await expect(page.locator('.pl-name')).toHaveText('Supported heel sit')
  await expect(page.locator('.pl-sub')).toHaveText('Get ready')
  await page.clock.runFor(10_500)
  await expect(page.locator('.pl-sub')).toHaveText('Hold')
  await expect(page.locator('.pl-num')).toHaveText(/^(30|29)$/)

  // pausing stops the clock
  const ctrls = page.locator('.pl-ctrls')
  await ctrls.getByRole('button', { name: 'Pause' }).click()
  await page.clock.runFor(20_000)
  await expect(page.locator('.pl-sub')).toHaveText('Paused')
  await expect(page.locator('.pl-num')).toHaveText(/^(30|29)$/)
  await ctrls.getByRole('button', { name: 'Resume' }).click()

  await page.clock.runFor(30_500)
  await expect(page.locator('.pl-side')).toHaveText('Set 2 of 3')
  await page.clock.runFor(35_500 * 2)

  // couch stretch: one side, switch, the other
  await expect(page.locator('.pl-name')).toHaveText('Couch stretch')
  await expect(page.locator('.pl-side')).toHaveText('First side')
  await page.getByRole('button', { name: 'Start now' }).click()
  await page.clock.runFor(45_500)
  await expect(page.locator('.pl-sub')).toHaveText('Switch sides')
  await expect(page.locator('.pl-side')).toHaveText('Other side')
  await page.clock.runFor(50_500)

  // reps are ticked off
  await expect(page.locator('.pl-name')).toHaveText('Wall slides + chin tucks')
  await expect(page.locator('.pl-next')).toHaveText('Last one')
  await page.getByRole('button', { name: 'Done', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Mobility done' })).toBeVisible()
  await expect(page.getByText(/^Quick version · \d+ min · today$/)).toBeVisible()
  await expect(page.locator('.rw-count')).toHaveText('1/5 this week')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(card(page).locator('.rw-dot.today')).toHaveClass(/quick/)
  const S = await state(page)
  expect(S.routineLogs[0]).toMatchObject({ name: 'Mobility', quick: true, stepsDone: 3, stepsTotal: 3 })
})

test('stopping part-way can log what was done', async ({ page }) => {
  await freshApp(page, '/settings')
  await addRoutine(page, LOWER)
  await page.getByRole('link', { name: 'Today' }).click()
  await card(page).getByRole('button', { name: 'Start Lower strength' }).click()
  await expect(page.getByText('2 rounds, as a circuit')).toBeVisible()
  await page.getByRole('button', { name: 'Start routine' }).click()

  await expect(page.locator('.pl-title')).toContainText('Round 1 of 2')
  await page.getByRole('button', { name: 'Skip' }).click()
  await page.getByRole('button', { name: 'Skip' }).click()
  await page.getByRole('button', { name: 'Skip' }).click()
  await expect(page.locator('.pl-name')).toHaveText('Peterson step-up')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByText('You\'ve done 1 of 6 exercises (2 rounds).')).toBeVisible()
  await page.getByRole('button', { name: 'Log what I did' }).click()
  await expect(page.getByText(/^1 of 6 exercises/)).toBeVisible()

  await page.goto('/history')
  await page.getByRole('radio', { name: 'Routines' }).click()
  await expect(page.locator('.lrow')).toContainText(/Lower strength.*1 of 6 exercises/)
  await expect(page.locator('.hm-c.mob.today')).toHaveCount(1)
})

test('build a routine in the editor and paste one as JSON', async ({ page }) => {
  await freshApp(page, '/settings')
  await card(page).getByRole('button', { name: 'New routine' }).click()
  await page.waitForURL('**/routine/new/edit')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('.msgs.err li')).toHaveText(['The routine needs a name.', 'Add at least one step.'])

  await page.getByLabel('Name', { exact: true }).fill('Evening')
  await page.getByRole('button', { name: 'Step', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Step' })
  await sheet.getByLabel('Name').fill('Pigeon')
  await sheet.getByLabel('Each side').check()
  await sheet.getByRole('button', { name: 'More seconds' }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.ed-ex')).toHaveText('1. Pigeon35 s / side')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForURL('**/settings')

  await card(page).getByRole('button', { name: 'Paste JSON' }).click()
  const paste = page.getByRole('dialog', { name: 'Paste routine JSON' })
  await paste.locator('textarea').fill('{ "name": "Desk", "perWeek": 7, "steps": [{ "name": "Chin tucks", "reps": 10 }, { "name": "" }] }')
  await paste.getByRole('button', { name: 'Add routine' }).click()
  await expect(paste.locator('.msgs.err')).toHaveText('Step 2 has no name.')
  await paste.locator('textarea').fill('[{ "name": "Desk", "perWeek": 7, "steps": [{ "name": "Chin tucks", "reps": 10 }] }]')
  await paste.getByRole('button', { name: 'Add routine' }).click()

  await expect(card(page).locator('.ed-name')).toHaveText(['Evening', 'Desk'])
  const S = await state(page)
  expect(S.routines.map(r => r.name)).toEqual(['Evening', 'Desk'])
  expect(S.routines[0].steps[0]).toMatchObject({ kind: 'hold', seconds: 35, sides: 2 })
})
