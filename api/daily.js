import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI;
let cachedClient = null;

async function getDb() {
    if (!cachedClient) {
        cachedClient = new MongoClient(uri);
        await cachedClient.connect();
    }
    return cachedClient.db('wordlecro');
}

export default async function handler(req, res) {
    // Dozvoli pozive s tvog GitHub Pages frontenda
    res.setHeader('Access-Control-Allow-Origin', 'https://cicko25cro.github.io');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    try {
        const db = await getDb();
        const col = db.collection('daily_scores');

        // GET /api/daily?day=2026-12-04 -> vraća top 20 za taj dan
        if (req.method === 'GET') {
            const day = String(req.query.day || '').trim();
            if (!day) return res.status(400).json({ error: 'Nedostaje day parametar' });

            const rezultati = await col
                .find({ day }, { projection: { _id: 0 } })
                .sort({ score: -1, attempts: 1, createdAt: 1 })
                .limit(20)
                .toArray();

            return res.status(200).json(rezultati);
        }

        // POST /api/daily -> sprema ili ažurira score igrača za taj dan
        if (req.method === 'POST') {
            const { day, playerId, nickname, score, attempts, won } = req.body || {};

            if (!day || !playerId || !nickname || typeof score !== 'number') {
                return res.status(400).json({ error: 'Neispravni podaci' });
            }

            const cistiNick = String(nickname).trim().slice(0, 18);

            // Jedan zapis po playerId + day (da isti igrač ne spama ljestvicu)
            await col.updateOne(
                { day, playerId },
                {
                    $setOnInsert: {
                        day,
                        playerId,
                        nickname: cistiNick,
                        score: Math.max(0, Math.round(score)),
                        attempts: Number(attempts) || 6,
                        won: Boolean(won),
                        createdAt: new Date()
                    }
                },
                { upsert: true }
            );

            return res.status(200).json({ ok: true });
        }

        return res.status(405).json({ error: 'Metoda nije podržana' });
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
}