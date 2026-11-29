const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SITE = "https://rayyan-anwar.github.io/helminth-egg-detection-yolo11/";
const OUT = path.join(process.cwd(), "artifacts");
fs.mkdirSync(OUT, { recursive: true });

async function waitForPublishedSite() {
  let last = "";
  for (let i = 0; i < 36; i++) {
    try {
      const response = await fetch(SITE, { cache: "no-store" });
      const body = await response.text();
      if (response.ok && body.includes("rizatasleem19@gmail.com") && body.includes("Helminth Vision")) return;
      last = `HTTP ${response.status}; waiting for expected page content`;
    } catch (error) { last = error.message; }
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  throw new Error(`Published site did not become ready: ${last}`);
}

(async () => {
  await waitForPublishedSite();
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
  });
  const failures = [];
  const pageErrors = [];
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    desktop.on("pageerror", error => pageErrors.push(`desktop: ${error.message}`));
    const response = await desktop.goto(SITE, { waitUntil: "networkidle", timeout: 60000 });
    assert.equal(response.status(), 200, "homepage must return HTTP 200");
    assert.match(await desktop.title(), /Helminth Egg Detection Research/i);
    assert.equal(await desktop.locator("#main-content").count(), 1, "main landmark must exist");
    assert.equal(await desktop.locator("#team a[href='mailto:rizatasleem19@gmail.com']").count(), 1, "Riza email must be visible in team section");
    assert.equal(await desktop.locator("#team a[href='mailto:anwarrayyan8979@gmail.com']").count(), 1, "Rayyan email must be visible in team section");

    const expectedThemes = ["teal", "blue", "midnight", "white", "lavender"];
    const selector = desktop.locator("#themeMode");
    assert.equal(await selector.locator("option").count(), 5, "all five themes must be offered");
    for (const theme of expectedThemes) {
      await selector.selectOption(theme);
      const state = await desktop.evaluate(() => ({
        value: document.querySelector("#themeMode").value,
        bodyClass: document.body.className,
        colorScheme: document.documentElement.style.colorScheme
      }));
      assert.equal(state.value, theme, `theme selector must apply ${theme}`);
      if (theme === "white" || theme === "lavender") assert.equal(state.colorScheme, "light");
      if (theme === "blue") assert.ok(state.bodyClass.includes("blue-theme"));
      if (theme === "midnight" || theme === "white" || theme === "lavender") assert.ok(state.bodyClass.includes(`theme-${theme}`));
    }
    await selector.selectOption("teal");
    await desktop.reload({ waitUntil: "networkidle" });
    assert.equal(await desktop.locator("#themeMode").inputValue(), "teal", "theme preference should persist after reload");

    const threeD = desktop.locator("#threeDMode");
    await threeD.click();
    await desktop.waitForTimeout(800);
    const shaderState = await desktop.evaluate(() => {
      const canvas = document.querySelector("#glassShader");
      const specimen = canvas?.parentElement;
      return {
        bodyActive: document.body.classList.contains("three-d-mode"),
        pressed: document.querySelector("#threeDMode")?.getAttribute("aria-pressed"),
        shader: canvas?.dataset.shader || "missing",
        canvasWidth: canvas?.width || 0,
        fallbackOpacity: specimen ? getComputedStyle(specimen.querySelector(".egg-art")).opacity : "0",
        shaderActive: specimen?.classList.contains("shader-active") || false
      };
    });
    assert.equal(shaderState.bodyActive, true, "3D mode must toggle on");
    assert.equal(shaderState.pressed, "true", "3D toggle must expose aria-pressed");
    assert.ok(["active", "unsupported", "error", "context-lost"].includes(shaderState.shader), `unexpected shader state: ${shaderState.shader}`);
    if (shaderState.shader === "active") {
      assert.equal(shaderState.shaderActive, true, "active WebGL shader must enable shader styling");
      assert.ok(shaderState.canvasWidth > 0, "active WebGL canvas must have a drawing buffer");
    } else {
      assert.ok(Number(shaderState.fallbackOpacity) > 0, "illustrative fallback must remain visible if WebGL is unavailable");
    }
    await threeD.click();
    assert.equal(await desktop.locator("body").evaluate(el => el.classList.contains("three-d-mode")), false, "3D mode must toggle off");
    await desktop.screenshot({ path: path.join(OUT, "desktop.png"), fullPage: true });

    const imageResults = await desktop.locator("img").evaluateAll(async images => {
      images.forEach(img => { img.loading = "eager"; });
      await Promise.all(images.map(img => img.decode().catch(() => null)));
      return images.map(img => ({ src: img.getAttribute("src"), alt: img.getAttribute("alt"), loaded: img.complete && img.naturalWidth > 0 }));
    });
    assert.ok(imageResults.length > 0, "research images should exist");
    assert.ok(imageResults.every(img => img.alt && img.alt.trim()), "all images must have alt text");
    assert.ok(imageResults.every(img => img.loaded), `all research images should load: ${JSON.stringify(imageResults.filter(img => !img.loaded))}`);

    const localLinks = await desktop.locator("a[href^='#']").evaluateAll(links => links.map(a => a.getAttribute("href").slice(1)));
    const missingTargets = await desktop.evaluate(ids => ids.filter(id => !document.getElementById(id)), localLinks);
    assert.deepEqual(missingTargets, [], "all in-page navigation links must have targets");

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    mobile.on("pageerror", error => pageErrors.push(`mobile: ${error.message}`));
    await mobile.goto(SITE, { waitUntil: "networkidle", timeout: 60000 });
    for (const width of [390, 360, 320]) {
      await mobile.setViewportSize({ width, height: 844 });
      const layout = await mobile.evaluate(() => {
        const viewport = document.documentElement.clientWidth;
        const overflowing = [...document.querySelectorAll("body *")].map(el => {
          const rect = el.getBoundingClientRect();
          return { tag: el.tagName, id: el.id, className: typeof el.className === "string" ? el.className.slice(0,100) : "", left: Math.round(rect.left*10)/10, right: Math.round(rect.right*10)/10, width: Math.round(rect.width*10)/10 };
        }).filter(el => el.right > viewport + 1 || el.left < -1).slice(0,20);
        return {
          viewport, document: document.documentElement.scrollWidth, overflowing,
          researchNavVisible: (() => {
            const link = document.querySelector('.nav-links a[href="#research"]');
            return !!link && getComputedStyle(link).display !== "none" && link.getBoundingClientRect().width > 0;
          })(),
          themeVisible: (() => {
            const el = document.querySelector("#themeMode");
            return !!el && el.getBoundingClientRect().width > 0;
          })()
        };
      });
      if (layout.document > layout.viewport + 1) {
        await mobile.screenshot({ path: path.join(OUT, `mobile-overflow-${width}.png`), fullPage: true });
        fs.writeFileSync(path.join(OUT, `overflow-${width}.json`), JSON.stringify(layout, null, 2));
      }
      assert.ok(layout.document <= layout.viewport + 1, `horizontal overflow at ${width}px: ${JSON.stringify(layout)}`);
      assert.equal(layout.researchNavVisible, true, `research navigation must remain visible at ${width}px`);
      assert.equal(layout.themeVisible, true, `theme selector must remain visible at ${width}px`);
    }
    await mobile.screenshot({ path: path.join(OUT, "mobile-390.png"), fullPage: true });

    const reduced = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    reduced.on("pageerror", error => pageErrors.push(`reduced-motion: ${error.message}`));
    await reduced.goto(SITE, { waitUntil: "networkidle", timeout: 60000 });
    const motion = await reduced.evaluate(() => ({
      revealOpacity: getComputedStyle(document.querySelector("#research")).opacity,
      animationDuration: getComputedStyle(document.querySelector(".pulse")).animationDuration
    }));
    assert.equal(motion.revealOpacity, "1", "content must remain visible with reduced motion");
    assert.ok(motion.animationDuration === "1e-05s" || motion.animationDuration === "0.00001s" || motion.animationDuration === "0s", `animations should be reduced: ${motion.animationDuration}`);
    
    assert.deepEqual(pageErrors, [], "no uncaught JavaScript errors should occur");
    fs.writeFileSync(path.join(OUT, "test-summary.json"), JSON.stringify({
      result: "PASS", testedAt: new Date().toISOString(), site: SITE,
      viewports: [1440, 390, 360, 320], themes: expectedThemes,
      shader: shaderState, images: imageResults.length, pageErrors
    }, null, 2));
    console.log("PASS: desktop, mobile, themes, navigation, images, accessibility basics, reduced motion and WebGL fallback checks");
  } catch (error) {
    fs.writeFileSync(path.join(OUT, "failure.txt"), error.stack || String(error));
    throw error;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
