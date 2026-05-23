// GET /api/slots?date=YYYY-MM-DD
// Returns available time slots for a given date

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const date = url.searchParams.get('date');

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return json({ error: 'Invalid date' }, 400);
  }

  // Validate: not in the past, must be at least 24h ahead
  const now = new Date();
  const dateObj = new Date(date + 'T00:00:00+07:00');
  const diffHours = (dateObj - now) / (1000 * 60 * 60);
  if (diffHours < 24) {
    return json({ slots: [] });
  }

  // Generate all slots: 09:00–16:00, 45-min slots, 10-min buffer
  const allSlots = generateSlots('09:00', '16:00', 45, 10);

  // Query booked slots from D1
  const booked = await env.abs_booking
    .prepare('SELECT time_start FROM bookings WHERE date = ? AND status != ?')
    .bind(date, 'cancelled')
    .all();

  const bookedTimes = new Set((booked.results || []).map(r => r.time_start));

  const slots = allSlots.map(s => ({
    time_start: s.start,
    time_end: s.end,
    available: !bookedTimes.has(s.start)
  }));

  return json({ date, slots });
}

function generateSlots(startStr, endStr, durationMin, bufferMin) {
  const slots = [];
  let [h, m] = startStr.split(':').map(Number);
  const [endH, endM] = endStr.split(':').map(Number);
  const endTotal = endH * 60 + endM;

  while (true) {
    const startTotal = h * 60 + m;
    const slotEnd = startTotal + durationMin;
    if (slotEnd > endTotal) break;

    slots.push({
      start: pad(h) + ':' + pad(m),
      end: pad(Math.floor(slotEnd / 60)) + ':' + pad(slotEnd % 60)
    });

    const next = slotEnd + bufferMin;
    h = Math.floor(next / 60);
    m = next % 60;
  }
  return slots;
}

function pad(n) { return String(n).padStart(2, '0'); }

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': 'https://anhducceo.com'
    }
  });
}
