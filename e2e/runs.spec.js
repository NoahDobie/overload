import { test, expect } from '@playwright/test'
import { freshApp, buildFrom, state } from './helpers.js'

const runCard = page => page.locator('.card', { hasText: 'Cardio this week' })

test('marking a run done asks for what you actually ran', async ({ page }) => {
  await buildFrom(page, 'Push / Pull')
  await page.getByRole('link', { name: 'Today' }).click()
  await expect(runCard(page).locator('.run-pill')).toHaveText(['Easy6k', 'Quality8k', 'Long13k'])
  await expect(runCard(page).locator('.count')).toHaveText('0/3')

  await runCard(page).getByRole('button', { name: /^Easy/ }).click()
  await expect(page.getByRole('button', { name: 'Mark done' })).toBeDisabled()
  await expect(page.getByText('Plan: 6 km · Zone 2, conversational')).toBeVisible()
  await expect(page.getByLabel('Distance (km)')).toHaveAttribute('placeholder', 'plan 6')
  await page.getByLabel('Distance (km)').fill('6,4')
  await page.getByLabel('Minutes').fill('35')
  await page.getByLabel('Notes').fill('felt easy')
  await page.getByRole('button', { name: 'Mark done' }).click()

  await expect(runCard(page).locator('.run-pill').first()).toHaveText('Easy6.4k · 35m')
  // every card stays the same size, whether or not it shows a time
  const sizes = await runCard(page).locator('.run-pill').evaluateAll(els => els.map(e => `${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`))
  expect(new Set(sizes).size).toBe(1)
  await expect(runCard(page).locator('.count')).toHaveText('1/3 · 6.4 km')
  const S = await state(page)
  expect(S.runs[0]).toMatchObject({ km: 6.4, planId: 'easy', notes: 'felt easy' })
})

test('run plan editing: rows, sheet, cap of 7, turning runs off', async ({ page }) => {
  await buildFrom(page, 'Push / Pull')
  await page.getByRole('link', { name: 'Edit program' }).click()
  const card = page.locator('.card', { has: page.getByRole('heading', { name: 'Weekly cardio' }) })
  await card.scrollIntoViewIfNeeded()
  await expect(card.locator('.ed-sum').first()).toHaveText('Run · 6 km planned · Zone 2, conversational')

  // edit one: clear its distance
  await card.locator('.ed-ex', { hasText: 'Quality' }).click()
  const sheet = page.getByRole('dialog', { name: 'Cardio session' })
  await sheet.getByLabel('Name', { exact: true }).fill('Tempo')
  await sheet.getByLabel(/Planned distance/).fill('')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(card.locator('.ed-ex', { hasText: 'Tempo' }).locator('.ed-sum')).toHaveText(/^Run · nothing planned/)

  // add up to the cap
  for (let i = 0; i < 4; i++) {
    await card.getByRole('button', { name: 'Session', exact: true }).click()
    await page.getByRole('button', { name: 'Done' }).click()
  }
  await expect(card.getByRole('button', { name: '7 sessions max' })).toBeDisabled()

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForURL('**/settings')
  const S = await state(page)
  expect(S.program.runs.plan).toHaveLength(7)
  expect(S.program.runs.plan[1]).toMatchObject({ name: 'Tempo', km: null })

  await page.getByRole('link', { name: 'Edit program' }).click()
  await page.getByLabel(/Weekly cardio/).uncheck()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForURL('**/settings')
  await page.getByRole('link', { name: 'Today' }).click()
  await expect(page.getByRole('link', { name: 'Build a program' })).toHaveCount(0)
  await expect(runCard(page)).toHaveCount(0)
})

test('importing a lifting-only file keeps the run plan', async ({ page }) => {
  await buildFrom(page, 'Push / Pull')
  const csv = 'Week,Day,DayName,Exercise,Sets,Reps\nA,1,Push,Flat Bench,3,5-8\n'
  await page.locator('input[type=file]').first().setInputFiles({ name: 'plan.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await expect(page.getByText('No cardio in this file: your current cardio plan is kept.')).toBeVisible()
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  expect((await state(page)).program.runs.plan.map(p => p.name)).toEqual(['Easy', 'Quality', 'Long'])
})

test('run units: miles shown and typed, km stored', async ({ page }) => {
  await buildFrom(page, 'Push / Pull')
  await page.getByRole('radio', { name: 'miles' }).click()
  await page.getByRole('link', { name: 'Today' }).click()
  await expect(runCard(page).locator('.run-pill')).toHaveText(['Easy3.7mi', 'Quality5mi', 'Long8.1mi'])
  await runCard(page).getByRole('button', { name: /^Easy/ }).click()
  await expect(page.getByText('Plan: 3.7 mi · Zone 2, conversational')).toBeVisible()
  await page.getByLabel('Distance (mi)').fill('4')
  await page.getByLabel('Hours').fill('1')
  await page.getByLabel('Minutes').fill('35')
  await page.getByRole('button', { name: 'Mark done' }).click()
  await expect(runCard(page).locator('.run-pill').first()).toHaveText('Easy4mi · 1.6h')
  await expect(runCard(page).locator('.count')).toHaveText('1/3 · 4 mi')
  await runCard(page).getByRole('button', { name: /^Easy/ }).click()
  await expect(page.getByLabel('Hours')).toHaveValue('1')
  await expect(page.getByLabel('Minutes')).toHaveValue('35')
  await page.keyboard.press('Escape')
  expect((await state(page)).runs[0]).toMatchObject({ km: 6.437, minutes: 95 })
  await page.getByRole('link', { name: 'History' }).click()
  await page.getByRole('radio', { name: 'Cardio' }).click()
  await expect(page.getByText(/4 mi · 95 min/)).toBeVisible()
})

test('a timed cardio session: spin bike with planned minutes', async ({ page }) => {
  await buildFrom(page, 'Push / Pull')
  await page.getByRole('link', { name: 'Edit program' }).click()
  const card = page.locator('.card', { has: page.getByRole('heading', { name: 'Weekly cardio' }) })
  await card.getByRole('button', { name: 'Session', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Cardio session' })
  await sheet.getByLabel('Name', { exact: true }).fill('Spin')
  await sheet.getByLabel('Type').selectOption('bike')
  await sheet.getByLabel(/Planned time/).fill('45')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(card.locator('.ed-ex', { hasText: 'Spin' }).locator('.ed-sum')).toHaveText('Bike · 45 min')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForURL('**/settings')

  await page.getByRole('link', { name: 'Today' }).click()
  await expect(runCard(page).locator('.run-pill')).toHaveText(['Easy6k', 'Quality8k', 'Long13k', 'Spin45m'])
  await runCard(page).getByRole('button', { name: /^Spin/ }).click()
  await expect(page.getByText('Plan: 45 min')).toBeVisible()
  await page.getByLabel('Minutes').fill('50')
  await page.getByRole('button', { name: 'Mark done' }).click()
  await expect(runCard(page).locator('.run-pill').last()).toHaveText('Spin50m')
  await expect(runCard(page).locator('.count')).toHaveText('1/4 · 50m')
  const S = await state(page)
  expect(S.runs[0]).toMatchObject({ name: 'Spin', type: 'bike', km: null, minutes: 50 })
})

test('+ adds an unplanned session for the week', async ({ page }) => {
  await buildFrom(page, 'Push / Pull')
  await page.getByRole('link', { name: 'Today' }).click()
  await runCard(page).getByRole('button', { name: 'Add cardio session' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add cardio' })
  await expect(sheet.getByRole('button', { name: 'Add', exact: true })).toBeDisabled()
  await sheet.getByLabel('Type').selectOption('swim')
  await expect(sheet.getByLabel('Name')).toHaveAttribute('placeholder', 'Swim')
  await sheet.getByLabel('Distance (km)').fill('1.5')
  await sheet.getByLabel('Minutes').fill('40')
  await sheet.getByRole('button', { name: 'Add', exact: true }).click()

  await expect(runCard(page).locator('.run-pill.extra')).toHaveText('Swim1.5k · 40m')
  await expect(runCard(page).locator('.count')).toHaveText('0/3 · 1.5 km')
  let S = await state(page)
  expect(S.runs[0]).toMatchObject({ planId: null, type: 'swim', name: 'Swim', km: 1.5, minutes: 40 })

  // open it again to change or delete it
  await runCard(page).locator('.run-pill.extra').click()
  await page.getByRole('dialog', { name: 'Cardio session' }).getByLabel('Name').fill('Pool')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(runCard(page).locator('.run-pill.extra')).toHaveText('Pool1.5k · 40m')
  await page.getByRole('link', { name: 'History' }).click()
  await page.getByRole('radio', { name: 'Cardio' }).click()
  await expect(page.locator('.lrow')).toContainText(/PoolExtra.* · Swim · 1.5 km · 40 min/)

  await page.getByRole('link', { name: 'Today' }).click()
  await runCard(page).locator('.run-pill.extra').click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(runCard(page).locator('.run-pill.extra')).toHaveCount(0)
  S = await state(page)
  expect(S.runs[0].deleted).toBe(true)
})
