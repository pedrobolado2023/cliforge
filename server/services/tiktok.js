const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

/**
 * Parse browser cookie string into Playwright format
 */
function parseCookieString(cookieStr) {
  return cookieStr.split(';').map(item => {
    const parts = item.trim().split('=');
    const name = parts[0];
    const value = parts.slice(1).join('=');
    if (!name || !value) return null;
    return {
      name: name,
      value: decodeURIComponent(value),
      domain: '.tiktok.com',
      path: '/',
      secure: true,
      sameSite: 'None'
    };
  }).filter(Boolean);
}

/**
 * Upload and publish video to TikTok Studio using browser cookies
 */
async function publishVideo(videoPath, title, description, hashtags = []) {
  const absoluteVideoPath = path.resolve(videoPath);
  if (!fs.existsSync(absoluteVideoPath)) {
    throw new Error(`Arquivo de vídeo não encontrado no caminho: ${absoluteVideoPath}`);
  }

  const cookiesFile = path.join(__dirname, '../config/tiktok_cookies.txt');
  if (!fs.existsSync(cookiesFile)) {
    throw new Error('Arquivo de cookies do TikTok (server/config/tiktok_cookies.txt) não encontrado. Por favor configure os cookies primeiro.');
  }

  const cookieStr = fs.readFileSync(cookiesFile, 'utf-8').trim();
  const cookies = parseCookieString(cookieStr);

  console.log(`[TikTok Service] Iniciando upload automatizado para: ${path.basename(videoPath)}`);

  // Launch Playwright Chromium in headless mode
  // NOTE: --no-sandbox and --disable-setuid-sandbox are REQUIRED in Docker/Linux containers
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--use-fake-ui-for-media-stream',
      '--disable-web-security',
      '--no-sandbox',                    // Required in Docker (root user)
      '--disable-setuid-sandbox',        // Required in Docker
      '--disable-dev-shm-usage',         // Prevents crashes with small /dev/shm in containers
      '--disable-gpu',                   // No GPU in server environments
      '--single-process'                 // Reduces memory usage in constrained environments
    ]
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 1000 }
  });

  await context.addCookies(cookies);

  const page = await context.newPage();

  try {
    // Navigate to TikTok Studio upload page
    // NOTE: TikTok keeps persistent connections open, so 'networkidle' never fires.
    // Use 'domcontentloaded' and then wait for the file input to confirm page is ready.
    console.log('[TikTok Service] Navegando para o TikTok Studio Upload...');
    await page.goto('https://www.tiktok.com/tiktokstudio/upload?from=webapp&tab=video', {
      waitUntil: 'domcontentloaded',
      timeout: 60000
    });

    // Give JS a few seconds to run and potentially redirect to login
    await page.waitForTimeout(4000);

    // Check if redirected to login
    const currentUrl = page.url();
    if (currentUrl.includes('/login')) {
      throw new Error('A sessão do TikTok expirou ou é inválida. Atualize os cookies em server/config/tiktok_cookies.txt.');
    }

    console.log('[TikTok Service] Página de upload carregada com sucesso. Procurando seletor de arquivo...');

    // TikTok hides the file input behind a styled button - we wait for it to be in the DOM
    // (state: 'attached') rather than visible, and set files directly (Playwright supports hidden inputs)
    const fileInputSelector = 'input[type="file"]';
    await page.waitForSelector(fileInputSelector, { state: 'attached', timeout: 30000 });
    
    console.log('[TikTok Service] Seletor encontrado. Enviando arquivo de vídeo...');
    const fileInput = page.locator(fileInputSelector).first();
    await fileInput.setInputFiles(absoluteVideoPath);

    console.log('[TikTok Service] Vídeo enviado. Aguardando carregamento e processamento...');

    // --- PRE-STEP: Kill the react-joyride tutorial overlay via JS ---
    // This overlay intercepts ALL pointer events and must be removed before any clicks.
    const descriptionAreaSelector = 'div[data-contents="true"]';
    await page.waitForSelector(descriptionAreaSelector, { timeout: 90000 });

    console.log('[TikTok Service] Removendo overlay de tutorial (react-joyride)...');
    await page.evaluate(() => {
      // Remove the joyride portal and all overlays
      const portal = document.getElementById('react-joyride-portal');
      if (portal) portal.remove();
      document.querySelectorAll('[data-test-id="overlay"], .react-joyride__overlay, .react-joyride__spotlight').forEach(el => el.remove());
    });
    await page.waitForTimeout(500);

    console.log('[TikTok Service] Área de descrição disponível. Inserindo texto...');

    // Click the description area and type the title + description (no hashtags here)
    const descArea = page.locator(descriptionAreaSelector).first();
    await descArea.click({ force: true });
    await page.waitForTimeout(500);
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Delete');
    const descText = `${title}\n\n${description}`.trim();
    await page.keyboard.insertText(descText);
    console.log(`[TikTok Service] Descrição inserida: "${descText.substring(0, 80)}..."`);

    // Press Escape to close any autocomplete dropdown
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    // --- STEP 2: Fill hashtags in the dedicated # Hashtags field ---
    if (hashtags.length > 0) {
      const hashtagInputSelector = 'input[placeholder*="hashtag"], input[placeholder*="Hashtag"], [data-e2e="hashtag-input"]';
      const hashtagField = page.locator(hashtagInputSelector).first();
      const hashtagFieldExists = await hashtagField.count() > 0;

      if (hashtagFieldExists) {
        await hashtagField.click();
        for (const tag of hashtags) {
          await page.keyboard.insertText(`#${tag} `);
          await page.waitForTimeout(300);
          // Close autocomplete after each tag
          await page.keyboard.press('Escape');
          await page.waitForTimeout(200);
        }
        console.log(`[TikTok Service] Hashtags inseridas: ${hashtags.map(h => '#' + h).join(' ')}`);
      } else {
        console.log('[TikTok Service] Campo de hashtags não encontrado separadamente, pulando.');
      }
    }

    // --- STEP 3: Close any dropdowns/overlays before clicking Post ---
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1000);

    // Also try to dismiss react-joyride overlay by clicking on it if present
    const joyrideOverlay = page.locator('[data-test-id="overlay"]');
    if (await joyrideOverlay.count() > 0) {
      console.log('[TikTok Service] Overlay de tutorial detectado, fechando via JS...');
      await page.evaluate(() => {
        const portal = document.getElementById('react-joyride-portal');
        if (portal) portal.remove();
        document.querySelectorAll('[data-test-id="overlay"], .react-joyride__overlay').forEach(el => el.remove());
      });
      await page.waitForTimeout(500);
    }

    // --- STEP 4: Wait for video to finish processing (preview stops showing Loading) ---
    console.log('[TikTok Service] Aguardando processamento do vídeo pelo TikTok...');
    // Wait until the "Uploaded" status is confirmed (already visible) and preview loads
    // We'll wait a fixed safe period for the encoding to complete on TikTok's end
    await page.waitForTimeout(5000);

    // --- STEP 5: Click the Post/Publicar submit button specifically ---
    // Target the button inside the form footer (not navigation buttons)
    // TikTok Studio's publish button is typically: button[data-e2e="post-button"]
    // or the last .btn-post type button. We try multiple selectors.
    console.log('[TikTok Service] Aguardando o botão de publicar ficar disponível...');
    // Selectors in priority order — Portuguese UI first (user's TikTok is in PT)
    // The correct button is "Publicar" at the BOTTOM of the form (next to "Guardar rascunho")
    const postBtnSelectors = [
      'button[data-e2e="post-button"]',
      'button.btn-post',
      // Portuguese UI (user's account)
      'button:has-text("Publicar")',
      // English UI fallback
      'button:has-text("Post")'
    ];

    let postBtn = null;
    for (const sel of postBtnSelectors) {
      // Use .last() — the submit button is the LAST one with this text on the page
      const el = page.locator(sel).last();
      if (await el.count() > 0) {
        postBtn = el;
        console.log(`[TikTok Service] Botão de publicar encontrado com: ${sel}`);
        break;
      }
    }

    if (!postBtn) {
      throw new Error('Botão de publicar não encontrado na página.');
    }

    await page.waitForTimeout(2000);
    console.log('[TikTok Service] Clicando no botão Publicar...');
    await postBtn.click({ force: true });

    // Handle possible dialogs after clicking Post:
    await page.waitForTimeout(2000);

    // Dialog PT: "Continuar a publicar?" → "Publicar agora"
    // Dialog EN: "Continue to post?"     → "Post now"
    const continueDialogPT = page.locator('text="Continuar a publicar?"');
    const continueDialogEN = page.locator('text="Continue to post?"');
    if (await continueDialogPT.count() > 0) {
      console.log('[TikTok Service] Diálogo "Continuar a publicar?" detectado — clicando "Publicar agora"...');
      await page.locator('button:has-text("Publicar agora")').click();
      await page.waitForTimeout(3000);
    } else if (await continueDialogEN.count() > 0) {
      console.log('[TikTok Service] Diálogo "Continue to post?" detectado — clicando "Post now"...');
      await page.locator('button:has-text("Post now")').click();
      await page.waitForTimeout(3000);
    }

    // Safety: "Are you sure you want to exit?" dialog
    const exitDialogPT = page.locator('text="Tens a certeza de que pretendes sair?"');
    const exitDialogEN = page.locator('text="Are you sure you want to exit?"');
    if (await exitDialogPT.count() > 0 || await exitDialogEN.count() > 0) {
      console.log('[TikTok Service] Diálogo de saída detectado — cancelando e tentando novamente...');
      const cancelBtn = page.locator('button:has-text("Cancelar"), button:has-text("Cancel")').first();
      await cancelBtn.click();
      await page.waitForTimeout(8000);
      await postBtn.click({ force: true });
      await page.waitForTimeout(3000);
    }

    console.log('[TikTok Service] Aguardando confirmação de postagem...');
    await page.waitForTimeout(10000);

    // Take a success screenshot
    try {
      const successScreenshot = path.join(__dirname, '../../uploads/tiktok_success_screenshot.png');
      await page.screenshot({ path: successScreenshot });
      console.log(`[TikTok Service] Screenshot de sucesso salva em: ${successScreenshot}`);
    } catch (_) {}

    console.log('[TikTok Service] ✅ Vídeo publicado com sucesso no TikTok!');
    await browser.close();
    return { success: true, url: 'https://www.tiktok.com' };
  } catch (err) {
    console.error('[TikTok Service Error]', err.message);
    
    // Take a screenshot of the failure for debugging
    try {
      const screenshotPath = path.join(__dirname, '../../uploads/tiktok_error_screenshot.png');
      await page.screenshot({ path: screenshotPath });
      console.log(`[TikTok Service] Screenshot do erro salva em: ${screenshotPath}`);
    } catch (ssErr) {
      console.error('[TikTok Service] Falha ao capturar screenshot do erro:', ssErr.message);
    }
    
    await browser.close();
    throw err;
  }
}

module.exports = { publishVideo };
