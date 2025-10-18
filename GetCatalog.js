import { createClient } from 'redis';

// Variables de entorno que configurarás en Lambda
const REDIS_HOST = process.env.REDIS_HOST;
const REDIS_PORT = process.env.REDIS_PORT;
const redisUrl = `rediss://${REDIS_HOST}:${REDIS_PORT}`; // Conexión segura

// Inicializar el cliente de Redis
const redisClient = createClient({
    url: redisUrl
});

redisClient.on('error', (err) => console.log('Error del Cliente de Redis', err));

export const handler = async (event) => {
    try {
        if (!redisClient.isOpen) {
            await redisClient.connect();
        }

        const serviceKeys = [];
        for await (const key of redisClient.scanIterator({ MATCH: 'service:*' })) {
            serviceKeys.push(key);
        }
        
        const catalog = [];
        if (serviceKeys.length > 0) {
            const promises = serviceKeys.map(key => redisClient.hGetAll(key));
            const results = await Promise.all(promises);
            results.forEach(serviceData => catalog.push(serviceData));
        }
        
        return {
            statusCode: 200,
            headers: {
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Headers": "Content-Type",
                "Access-Control-Allow-Methods": "GET,OPTIONS"
            },
            body: JSON.stringify(catalog)
        };
        
    } catch (e) {
        console.error("Error:", e);
        return {
            statusCode: 500,
            headers: { "Access-Control-Allow-Origin": "*" },
            body: JSON.stringify({ error: `Error interno del servidor: ${e.message}` })
        };
    }
};