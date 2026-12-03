import { expect, test } from '@playwright/test'

test('inspects WAID, compares reconstruction, reviews and exports to disk', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Parede do poço' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Imagem acústica do intervalo' })).toBeVisible()
  await page.getByRole('button', { name: 'Executar reconstrução' }).click()
  await expect(page.getByRole('slider', { name: 'Posição do comparador' })).toBeVisible()
  await page.getByRole('slider', { name: 'Posição do comparador' }).fill('72')
  const canvas = page.getByRole('img', { name: 'Imagem acústica do intervalo' })
  const cnn = await canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL())
  await page.getByLabel('Comparar com').selectOption('baseline')
  expect(await canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL())).not.toBe(cnn)
  await page.getByRole('button', { name: /^Validar/ }).click()
  await expect(page.getByRole('heading', { name: 'Validação da reconstrução' })).toBeVisible()
  await page.getByRole('button', { name: 'Revisar regiões', exact: true }).click()
  await page.getByRole('button', { name: 'Ocultar divergência' }).click()
  expect(await canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL())).toBe(cnn)
  await page.getByLabel('Anotação').fill('Conferir continuidade no intervalo.')
  await page.getByRole('button', { name: 'Salvar anotação' }).click()
  await expect(page.getByText('Anotação salva.')).toBeVisible()
  await page.getByRole('button', { name: 'Assistente GeoNexo' }).click()
  await page.getByRole('button', { name: 'Resumir intervalo' }).click()
  await expect(page.getByRole('log')).toContainText('TATU-22')
  await page.getByRole('button', { name: 'Fechar assistente' }).click()

  await page.getByRole('button', { name: 'Parâmetros' }).click()
  await page.getByLabel('Limiar de divergência').fill('0.10')
  const applied = page.waitForResponse((response) => response.url().endsWith('/workspace/inspect') && response.ok())
  await page.getByRole('button', { name: 'Aplicar parâmetros' }).click()
  await applied
  await expect(page.getByLabel('Anotação')).toHaveValue('')
  await expect(page.getByText('Anotação salva.')).toHaveCount(0)

  await page.getByRole('button', { name: /^Relatório/ }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Baixar JSON' }).click()
  expect((await download).suggestedFilename()).toMatch(/^geonexo-tatu22.*\.json$/)
})

test('renders a rotatable cylinder and opens the model selector on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await expect(page.locator('.model-host canvas')).toBeVisible()
  await page.getByRole('button', { name: 'Girar poço' }).click()
  await page.getByRole('button', { name: 'Assistente GeoNexo' }).click()
  await page.getByRole('button', { name: 'Síntese local', exact: true }).click()
  await expect(page.getByRole('button', { name: /Gemini/ })).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(overflow).toBe(false)
})

test('imports a CSV and reconstructs a natural gap without a validation metric', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Importar CSV', exact: true }).click()
  const header = ['DEPTH', ...Array.from({ length: 180 }, (_, column) => `IMG_AMP[${column}]`)]
  const rows = Array.from({ length: 8 }, (_, row) =>
    [2400 + row / 10, ...Array.from({ length: 180 }, (_, column) => column === 50 ? -9999 : 25 + column / 17)])
  await page.getByLabel('Arquivo CSV').setInputFiles({
    name: 'Poço teste.csv', mimeType: 'text/csv',
    buffer: Buffer.from([header, ...rows].map((row) => row.join(';')).join('\n'), 'utf8'),
  })
  await page.getByRole('button', { name: 'Carregar CSV' }).click()
  await expect(page.getByText('Poço teste', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Executar reconstrução' }).click()
  await expect(page.getByRole('slider', { name: 'Posição do comparador' })).toBeVisible()
  await page.getByRole('button', { name: /^Validar/ }).click()
  await expect(page.getByText('A lacuna natural não tem valores de referência para calcular erro.')).toBeVisible()
})
