# A+ Setup Scanner — Production-style version

This is the version for your actual goal:

> Open the website every day and see which of your 10 stocks are true A+ setups.

## Your fixed 10 stocks

AAOI, CELH, LITE, DIOD, GNRC, VSH, POWI, GEVG, FRMI, AXTI

## What it analyzes

- Bullish trend
- Price above 9 EMA
- Price above 21 EMA
- Volume profile POC above current price
- Bullish theme/sector benchmark

## Market data

This version uses Polygon through the environment variable:

POLYGON_API_KEY

This is required. Without it, the website will show a setup error.

## Railway setup

1. Upload this project to GitHub.
2. Create Railway project from that GitHub repo.
3. In Railway, open your service.
4. Go to Variables.
5. Add:

POLYGON_API_KEY=your_polygon_key_here

6. Deploy.

## Railway commands

Build command:

npm install

Start command:

npm start

## Notes

- POC is calculated from recent 15-minute candles.
- This is much closer to a real volume-profile setup than the old Yahoo MVP.
- For exact TradingView POC parity, you would still need to match TradingView's volume-profile settings exactly.
- Some tickers may fail if the data provider does not recognize them. If GEVG or FRMI is not a public stock ticker, the app will show that ticker as an error instead of guessing.
