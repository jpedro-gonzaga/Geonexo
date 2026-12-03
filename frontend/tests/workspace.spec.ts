import { expect, test, type Page } from '@playwright/test'

async function openWaid(page: Page, name = 'TATU-22') {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Inicie sua análise' })).toBeVisible()
  await page.getByRole('button', { name: 'Amostras WAID' }).click()
  await page.getByRole('dialog', { name: 'Amostras WAID' }).getByRole('button', { name, exact: true }).click()
  await expect(page.getByRole('img', { name: 'Imagem acústica do intervalo' })).toBeVisible()
}

test('uses the full-width home background and tall illustrated cards on desktop', async ({ page }) => {
  const phases = ['explorar', 'reconstruir', 'validar', 'revisar', 'relatorio']
  const assets = Promise.all(phases.map((phase) =>
    page.waitForResponse((response) => response.url().endsWith(`/images/fase-${phase}.webp`))))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Como funciona' })).toBeVisible()
  const cards = page.locator('.home-flow > li')
  await expect(cards).toHaveCount(5)
  for (const response of await assets) {
    expect(response.ok()).toBe(true)
    expect(response.headers()['content-type']).toContain('image/webp')
  }
  await expect(page.locator('.home-background img')).toHaveJSProperty('naturalWidth', 1672)
  expect(await page.locator('.home-background').evaluate((element) =>
    element.getBoundingClientRect().width)).toBe(await page.evaluate(() => document.documentElement.clientWidth))
  await expect(cards.first().getByRole('heading', { name: 'Explorar' })).toHaveCSS('text-align', 'center')
  await expect(cards.first().getByText('Inspecione o perfil acústico e encontre regiões de interesse.')).toBeVisible()
  expect((await cards.first().boundingBox())?.height).toBeGreaterThanOrEqual(220)
})

test('slides the active stage indicator and honors reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await openWaid(page)
  const indicator = page.locator('.workflow-indicator')
  await indicator.evaluate((element) => {
    element.addEventListener('transitionrun', (event) => {
      if (event instanceof TransitionEvent && event.propertyName === 'transform') {
        element.setAttribute('data-slide-observed', 'true')
      }
    })
  })

  await page.getByRole('button', { name: /^Reconstruir/ }).click()
  await expect(page.getByRole('heading', { name: 'Comparação', exact: true })).toBeVisible()
  await expect(indicator).toHaveAttribute('data-slide-observed', 'true')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await indicator.evaluate((element) => parseFloat(getComputedStyle(element).transitionDuration))).toBeLessThan(0.01)
  await page.getByRole('button', { name: /^Validar/ }).click()
  await expect(page.getByRole('heading', { name: 'Validação da reconstrução' })).toBeVisible()
})

test('keeps all five cards in view on a shorter desktop and lists older projects', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const well of ['TATU-22', 'ANTILOPE-25', 'ANTILOPE-37', 'BOTOROSA-47']) {
    await openWaid(page, well)
    await expect(page.getByText('Salvo neste navegador')).toBeVisible()
  }
  await page.getByRole('button', { name: 'Início do GeoNexo' }).click()
  await expect(page.locator('.home-recents .recent-card')).toHaveCount(3)
  const cards = page.locator('.home-flow > li')
  await expect(cards).toHaveCount(5)
  expect(await cards.evaluateAll((items) =>
    items.every((item) => item.getBoundingClientRect().bottom <= window.innerHeight))).toBe(true)

  await page.getByRole('button', { name: 'Ver todos os projetos' }).click()
  const projects = page.getByRole('dialog', { name: 'Projetos recentes' })
  await expect(projects.locator('.recent-card')).toHaveCount(4)
  await expect(projects.getByRole('button', { name: /TATU-22.*Petrobras/ })).toBeVisible()
})

test('inspects WAID, compares reconstruction, reviews and exports to disk', async ({ page }) => {
  await openWaid(page)
  await expect(page.getByRole('heading', { name: 'Parede do poço' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Imagem acústica do intervalo' })).toBeVisible()
  const contextToggle = page.getByRole('button', { name: 'Contexto do intervalo' })
  await contextToggle.click()
  await expect(page.getByText('Amostras medidas')).toBeHidden()
  await contextToggle.click()
  await page.getByRole('button', { name: 'Executar reconstrução' }).click()
  await expect(page.getByRole('slider', { name: 'Posição do comparador' })).toBeVisible()
  await page.getByRole('slider', { name: 'Posição do comparador' }).fill('72')
  const canvas = page.getByRole('img', { name: 'Imagem acústica do intervalo' })
  const cnn = await canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL())
  await page.getByLabel('Comparar com').selectOption('baseline')
  expect(await canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL())).not.toBe(cnn)
  await page.getByRole('button', { name: /^Validar/ }).click()
  await expect(page.getByRole('heading', { name: 'Validação da reconstrução' })).toBeVisible()
  await page.getByRole('button', { name: 'Concluir validação', exact: true }).click()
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
  const phaseRequests: string[] = []
  page.on('request', (request) => { if (request.url().includes('/images/fase-')) phaseRequests.push(request.url()) })
  await openWaid(page)
  await page.getByRole('button', { name: '3D', exact: true }).click()
  const webgl = page.locator('.model-host canvas')
  const fallback = page.getByText('3D indisponível neste navegador. Selecione 2D para continuar.')
  await expect(webgl.or(fallback)).toBeVisible()
  if (test.info().project.name === 'chromium') await expect(webgl).toBeVisible()
  if (await webgl.isVisible()) await page.getByRole('button', { name: 'Girar poço' }).click()
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await expect(page.getByRole('img', { name: 'Imagem acústica do intervalo' })).toBeVisible()
  await page.getByRole('button', { name: 'Assistente GeoNexo' }).click()
  await page.getByRole('button', { name: 'Síntese local', exact: true }).click()
  await expect(page.getByRole('button', { name: /Gemini/ })).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(overflow).toBe(false)
  await page.getByRole('button', { name: 'Fechar assistente' }).click()
  await page.getByRole('button', { name: 'Início do GeoNexo' }).click()
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(page.locator('.home-background img')).toHaveJSProperty('naturalWidth', 680)
  await expect(page.getByRole('heading', { name: 'Como funciona' })).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Projetos recentes' })).toBeVisible()
  expect(phaseRequests).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true)
})

test('imports a CSV and reconstructs a natural gap without a validation metric', async ({ page }) => {
  await openWaid(page)
  await expect(page.getByText('Salvo neste navegador')).toBeVisible()
  await page.getByRole('button', { name: 'Início do GeoNexo' }).click()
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
  await page.getByRole('button', { name: 'Início do GeoNexo' }).click()
  await expect(page.getByRole('button', { name: /Poço teste/ })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: /TATU-22.*Petrobras/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Poço teste/ })).toHaveCount(0)
  const stored = await page.evaluate(() => new Promise<string[]>((resolve, reject) => {
    const database = indexedDB.open('geonexo-workspace')
    database.onerror = () => reject(database.error)
    database.onsuccess = () => {
      const read = database.result.transaction('projects').objectStore('projects').getAll()
      read.onerror = () => reject(read.error)
      read.onsuccess = () => {
        database.result.close()
        resolve(read.result.map((project) => project.data.well_id as string))
      }
    }
  }))
  expect(stored).toEqual(['tatu22'])
})

test('resumes a WAID project and clears validation when reconstruction changes', async ({ page }) => {
  await openWaid(page)
  await page.getByRole('button', { name: /^Relatório/ }).click()
  await expect(page.getByText('Execute uma reconstrução para exportar o relatório.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Baixar JSON' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Ir para reconstrução' }).click()
  await page.getByRole('button', { name: 'Executar reconstrução' }).click()
  await expect(page.getByRole('slider', { name: 'Posição do comparador' })).toBeVisible()
  await page.getByRole('button', { name: /^Validar/ }).click()
  await page.getByRole('button', { name: 'Concluir validação' }).click()
  await expect(page.getByRole('button', { name: /^Validar/ })).toHaveAttribute('data-complete', 'true')
  await expect(page.getByText('Salvo neste navegador')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: /TATU-22.*Petrobras/ })).toContainText('60%')
  await page.getByRole('button', { name: 'Abrir último projeto' }).click()
  await expect(page.getByRole('button', { name: /^Revisar/ })).toHaveAttribute('aria-current', 'step')
  await expect(page.getByRole('button', { name: /^Validar/ })).toHaveAttribute('data-complete', 'true')
  await page.getByLabel('Anotação').fill('Rascunho da configuração anterior')
  await page.getByRole('button', { name: 'Parâmetros' }).click()
  await page.getByLabel('Limiar de divergência').fill('0.12')
  await page.getByRole('button', { name: 'Aplicar parâmetros' }).click()
  await expect(page.getByLabel('Anotação')).toHaveValue('')
  await expect(page.getByRole('button', { name: /^Validar/ })).toHaveAttribute('data-complete', 'false')
  await page.getByRole('button', { name: /^Relatório/ }).click()
  await page.getByRole('button', { name: 'Baixar JSON' }).click()
  await expect(page.getByRole('button', { name: /^Relatório/ })).toHaveAttribute('data-complete', 'true')
  await page.getByRole('button', { name: /^Revisar/ }).click()
  await page.getByLabel('Anotação').fill('Parecer atualizado')
  await page.getByRole('button', { name: 'Salvar anotação' }).click()
  await expect(page.getByRole('button', { name: /^Relatório/ })).toHaveAttribute('data-complete', 'false')
})

test('protects a saved project against a stale copy in another tab', async ({ page, context }) => {
  await openWaid(page)
  await expect(page.getByText('Salvo neste navegador')).toBeVisible()
  const other = await context.newPage()
  await other.goto('/')
  await other.getByRole('button', { name: 'Abrir último projeto' }).click()
  await expect(other.getByText('Salvo neste navegador')).toBeVisible()

  await page.getByRole('button', { name: 'Executar reconstrução' }).click()
  await expect(page.getByRole('slider', { name: 'Posição do comparador' })).toBeVisible()
  await expect(page.getByText('Salvo neste navegador')).toBeVisible()
  await other.getByRole('button', { name: /^Revisar/ }).click()
  await expect(other.getByText('Outra aba atualizou este projeto. Suas alterações ficam nesta aba.')).toBeVisible()
  await other.reload()
  await other.getByRole('button', { name: 'Abrir último projeto' }).click()
  await expect(other.getByRole('slider', { name: 'Posição do comparador' })).toBeVisible()
})
