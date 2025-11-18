// frontend/src/TradingViewPage.jsx
import React, { useEffect, useRef } from 'react';
import { createChart, CandlestickSeries } from 'lightweight-charts';

function TradingViewPage() {
  const chartContainerRef = useRef(null);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    // 1) Create chart
    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: 'solid', color: 'black' },
        textColor: 'white',
      },
    });

    // 2) Add candlestick series (v5 style)
    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#26a69a',
      downColor: '#ef5350',
      borderVisible: false,
      wickUpColor: '#26a69a',
      wickDownColor: '#ef5350',
      priceFormat: { type: 'price', precision: 5, minMove: 0.00001 },
    });

    // 3) Fetch bootstrap data with visibility
    const bootstrap = async () => {
      try {
        console.log('[bootstrap] fetching OHLC…');
        const res = await fetch('https://www.bitstamp.net/api/v2/ohlc/xrpusd/?limit=100&step=14400');
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        const rows = data?.data?.ohlc ?? [];
        if (!Array.isArray(rows) || rows.length === 0) {
          throw new Error('No OHLC rows returned');
        }

        const ohlc = rows.map((bar) => ({
          time: parseInt(bar.timestamp, 10),     // seconds since epoch (UTC)
          open: parseFloat(bar.open),
          high: parseFloat(bar.high),
          low: parseFloat(bar.low),
          close: parseFloat(bar.close),
        }));

        console.log(`[bootstrap] bars=${ohlc.length}, last=${JSON.stringify(ohlc[ohlc.length - 1])}`);
        series.setData(ohlc);
        chart.timeScale().fitContent();

        // 4) Live updates (optional, add after confirming bootstrap renders)
        liveUpdates(series, ohlc[ohlc.length - 1]);
      } catch (err) {
        console.error('[bootstrap] failed:', err);
      }
    };

    // Live updates function kept scoped (cleaner closures)
    const liveUpdates = (series, latestInitial) => {
      const interval = 14400; // 4h
      let latest = latestInitial;

      const ws = new WebSocket('wss://ws.bitstamp.net');

      ws.onopen = () => {
        console.log('[ws] open, subscribing');
        ws.send(JSON.stringify({
          event: 'bts:subscribe',
          data: { channel: 'live_trades_xrpusd' },
        }));
      };

      ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(msg.data);
          if (parsed.event !== 'trade') return;

          const trade = parsed.data;
          const price = parseFloat(trade.price);
          const ts = parseInt(trade.timestamp, 10);
          const bucketTime = Math.floor(ts / interval) * interval;

          if (latest && latest.time === bucketTime) {
            const updated = {
              time: latest.time,
              open: latest.open,
              high: Math.max(latest.high, price),
              low: Math.min(latest.low, price),
              close: price,
            };
            latest = updated;
            series.update(updated);
          } else {
            const newCandle = {
              time: bucketTime,
              open: price,
              high: price,
              low: price,
              close: price,
            };
            latest = newCandle;
            series.update(newCandle);
          }
        } catch (e) {
          console.error('[ws] parse/update error:', e);
        }
      };

      ws.onerror = (e) => console.error('[ws] error:', e);
      ws.onclose = () => console.log('[ws] closed');

      // Cleanup on unmount
      cleanupFns.push(() => ws.readyState === WebSocket.OPEN && ws.close());
    };

    // Cleanup registry
    const cleanupFns = [];
    cleanupFns.push(() => chart.remove());

    // Start
    bootstrap();

    return () => {
      cleanupFns.forEach((fn) => {
        try { fn(); } catch {}
      });
    };
  }, []);

  // Ensure non-zero size
  return (
    <div
      ref={chartContainerRef}
      style={{
        width: '800px',
        height: '500px',
      }}
    />
  );
}

export default TradingViewPage;
