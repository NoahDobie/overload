import { test, expect } from '@playwright/test'
import { buildFrom, state, setState } from './helpers.js'

test('a day done at the gym keeps its own weights, and past workouts can be tagged', async ({ page }) => {
  await buildFrom(page, 'Upper / Lower')
  // A logged Upper 1 workout from before locations existed.
  await setState(page, s => {
    const day = s.program.days[0], ex = day.exercises[0]
    s.sessions = [{ id: 'old', dayId: day.id, date: '2026-10-01', updatedAt: 1, entries: [{ name: ex.name, sets: Array.from({ length: ex.sets }, () => ({ w: 100, r: ex.repMin, done: true })) }] }]
  })
  const dayName = (await state(page)).program.days[0].name

  await page.goto('/program')
  page.once('dialog', d => d.accept('Fit4less'))
  await page.getByLabel(`Location for ${dayName}`).selectOption('+new')
  await expect(page.getByLabel(`Location for ${dayName}`)).toHaveValue('Fit4less')
  page.once('dialog', d => { expect(d.message()).toContain('Mark 1 past workout'); d.accept() })
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForURL('**/settings')
  let s = await state(page)
  expect(s.program.days[0].location).toBe('Fit4less')
  expect(s.sessions[0].location).toBe('Fit4less')

  await page.getByRole('link', { name: 'Today' }).click()
  await page.getByRole('button', { name: dayName, exact: true }).click()     // the rotation has moved on to day 2
  await expect(page.getByText(/Day 1 · Fit4less/)).toBeVisible()
  await page.getByRole('button', { name: 'Start workout' }).click()
  await page.waitForURL('**/workout')
  await expect(page.getByLabel('Location', { exact: true })).toHaveValue('Fit4less')
  await expect(page.getByLabel('set 1 weight', { exact: true }).first()).toHaveValue('100')

  // Doing it at home instead: no history there yet, so it starts from the gym's weight, flagged.
  page.once('dialog', d => d.accept('Home'))
  await page.getByLabel('Location', { exact: true }).selectOption('+new')
  await expect(page.getByText(/First time here\. Last at Fit4less/).first()).toBeVisible()
  await page.getByLabel('set 1 weight', { exact: true }).first().fill('50')
  await page.getByRole('button', { name: 'Done set 1' }).first().click()
  page.once('dialog', d => d.accept())
  await page.getByRole('button', { name: 'Finish', exact: true }).click()
  await page.waitForURL(/\/$/)
  s = await state(page)
  expect(s.sessions.at(-1).location).toBe('Home')
})

test('Enter adds the typed exercise name', async ({ page }) => {
  await buildFrom(page, 'Full body')
  await page.goto('/program')
  await page.getByRole('button', { name: 'Exercise' }).first().click()
  await page.getByLabel('Exercise name').fill('Garage Sled Push')
  await page.getByLabel('Exercise name').press('Enter')
  await expect(page.getByRole('dialog', { name: 'Exercise' }).getByRole('textbox').first()).toHaveValue('Garage Sled Push')
})
