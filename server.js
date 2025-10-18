const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Detect environment and load appropriate Puppeteer
const isProduction = process.env.RENDER || process.env.NODE_ENV === 'production';

let puppeteer;
let chromium;

if (isProduction) {
  // Production: Use puppeteer-core with @sparticuz/chromium
  puppeteer = require('puppeteer-core');
  chromium = require('@sparticuz/chromium');
} else {
  // Local: Use regular puppeteer
  puppeteer = require('puppeteer');
}

app.get('/', (req, res) => {
  res.json({ 
    status: 'running',
    message: 'Google Maps Scraper API',
    environment: isProduction ? 'production' : 'local',
    endpoints: {
      scrape: '/scrape?url=YOUR_GOOGLE_MAPS_URL'
    }
  });
});

app.get('/scrape', async (req, res) => {
  const { url } = req.query;

  if (!url) {
    return res.status(400).json({ 
      success: false, 
      error: 'Missing URL parameter. Example: /scrape?url=https://google.com/maps/place/...' 
    });
  }

  if (!url.includes('google.com/maps')) {
    return res.status(400).json({ 
      success: false, 
      error: 'Invalid URL. Must be a Google Maps URL.' 
    });
  }

  const timeoutId = setTimeout(() => {
    if (!res.headersSent) {
      res.status(504).json({
        success: false,
        error: 'Scraping timeout. Try again.'
      });
    }
  }, 25000);

  try {
    console.log('Starting scrape for:', url);
    console.log('Environment:', isProduction ? 'Production' : 'Local');
    
    let launchOptions;
    
    if (isProduction) {
      launchOptions = {
        args: chromium.args,
        defaultViewport: chromium.defaultViewport,
        executablePath: await chromium.executablePath(),
        headless: chromium.headless,
      };
    } else {
      launchOptions = {
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--disable-gpu'
        ]
      };
    }
    
    const browser = await puppeteer.launch(launchOptions);
    const page = await browser.newPage();
    
    page.setDefaultNavigationTimeout(60000);
    
    await page.setViewport({ width: 1280, height: 800 });
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');
    
    await page.goto(url, { 
      waitUntil: 'domcontentloaded',
      timeout: 60000 
    });

    // Wait for MULTIPLE possible selectors (Google Maps structure varies)
    try {
      await Promise.race([
        page.waitForSelector('h1', { timeout: 10000 }),
        page.waitForSelector('[role="main"]', { timeout: 10000 }),
        page.waitForSelector('div.F7nice', { timeout: 10000 })
      ]);
    } catch (e) {
      console.log('Main selectors not found, continuing anyway...');
    }
    
    // Extra wait for dynamic content
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    const data = await page.evaluate(() => {
      // Get place name (try multiple selectors)
      let name = null;
      const nameElement1 = document.querySelector('h1');
      if (nameElement1) name = nameElement1.innerText;
      
      if (!name) {
        const nameElement2 = document.querySelector('h1.DUwDvf');
        if (nameElement2) name = nameElement2.innerText;
      }

      // Get rating (multiple methods)
      let rating = null;
      
      const ratingElement1 = document.querySelector('span.ceNzKf[aria-label*="stars"]');
      if (ratingElement1) {
        const ratingText = ratingElement1.getAttribute('aria-label');
        rating = ratingText ? parseFloat(ratingText.match(/[\d.]+/)?.[0]) : null;
      }
      
      if (!rating) {
        const ratingElement2 = document.querySelector('div.F7nice span[aria-hidden="true"]');
        if (ratingElement2 && ratingElement2.innerText) {
          rating = parseFloat(ratingElement2.innerText);
        }
      }
      
      if (!rating) {
        const ratingElement3 = document.querySelector('span[role="img"][aria-label*="stars"]');
        if (ratingElement3) {
          const ratingText = ratingElement3.getAttribute('aria-label');
          rating = ratingText ? parseFloat(ratingText.match(/[\d.]+/)?.[0]) : null;
        }
      }

      // Get review count
      const reviewElement = document.querySelector('span[aria-label*="reviews"]');
      const reviewText = reviewElement ? reviewElement.getAttribute('aria-label') : null;
      const reviewCount = reviewText ? parseInt(reviewText.replace(/[^\d]/g, '')) : null;

      return { name, rating, reviewCount };
    });

    await browser.close();
    clearTimeout(timeoutId);
    
    console.log('Scrape successful:', data);

    if (!res.headersSent) {
      res.json({
        success: true,
        data: data,
        scrapedAt: new Date().toISOString()
      });
    }

  } catch (error) {
    clearTimeout(timeoutId);
    console.error('Scraping error:', error);
    
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📍 Environment: ${isProduction ? 'Production' : 'Local'}`);
  console.log(`📍 Local: http://localhost:${PORT}`);
});