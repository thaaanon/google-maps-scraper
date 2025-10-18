const express = require('express');
const puppeteer = require('puppeteer');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Health check endpoint
app.get('/', (req, res) => {
  res.json({
    status: 'running',
    message: 'Google Maps Scraper API',
    endpoints: {
      scrape: '/scrape?url=YOUR_GOOGLE_MAPS_URL'
    }
  });
});

app.get('/scrape', async (req, res) => {
  const { url } = req.query;

  // Validate URL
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

  try {
    console.log('Starting scrape for:', url);

    // Launch browser
    const browser = await puppeteer.launch({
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
    });

    const page = await browser.newPage();

    // Set viewport and user agent
    await page.setViewport({ width: 1280, height: 800 });
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');

    // Navigate to URL
    await page.goto(url, {
      waitUntil: 'networkidle2',
      timeout: 30000
    });

    // Wait for content to load
    await page.waitForSelector('h1', { timeout: 10000 });

    // Extra wait to ensure dynamic content loads (using modern approach)
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Extract data
    const data = await page.evaluate(() => {
      // Get place name
      const nameElement = document.querySelector('h1');
      const name = nameElement ? nameElement.innerText : null;

      // Get rating - try multiple methods
      let rating = null;

      // Method 1: Look for span with class ceNzKf and aria-label containing "stars"
      const ratingElement1 = document.querySelector('span.ceNzKf[aria-label*="stars"]');
      if (ratingElement1) {
        const ratingText = ratingElement1.getAttribute('aria-label');
        rating = ratingText ? parseFloat(ratingText.match(/[\d.]+/)?.[0]) : null;
      }

      // Method 2: If Method 1 fails, look for aria-hidden span with rating number
      if (!rating) {
        const ratingElement2 = document.querySelector('div.F7nice span[aria-hidden="true"]');
        if (ratingElement2) {
          rating = parseFloat(ratingElement2.innerText);
        }
      }

      // Method 3: Any span with aria-label containing "stars" (fallback)
      if (!rating) {
        const ratingElement3 = document.querySelector('span[role="img"][aria-label*="stars"]');
        if (ratingElement3) {
          const ratingText = ratingElement3.getAttribute('aria-label');
          rating = ratingText ? parseFloat(ratingText.match(/[\d.]+/)?.[0]) : null;
        }
      }

      // Get review count - look for aria-label containing "reviews"
      const reviewElement = document.querySelector('span[aria-label*="reviews"]');
      const reviewText = reviewElement ? reviewElement.getAttribute('aria-label') : null;
      const reviewCount = reviewText ? parseInt(reviewText.replace(/[^\d]/g, '')) : null;

      return { name, rating, reviewCount };
    });


    await browser.close();
    console.log('Scrape successful:', data);

    res.json({
      success: true,
      data: data,
      scrapedAt: new Date().toISOString()
    });

  } catch (error) {
    console.error('Scraping error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📍 Local: http://localhost:${PORT}`);
});