import { createClient } from 'redis';
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

// Variables de entorno que configurarás en Lambda
const REDIS_HOST = process.env.REDIS_HOST;
const REDIS_PORT = process.env.REDIS_PORT;
const S3_BUCKET_NAME = process.env.S3_BUCKET_NAME;

const redisUrl = `rediss://${REDIS_HOST}:${REDIS_PORT}`; // Conexión segura
const redisClient = createClient({ url: redisUrl });
redisClient.on('error', (err) => console.log('Error del Cliente de Redis', err));

const s3Client = new S3Client({});

export const handler = async (event, context) => {
    try {
        if (!event.body) {
            return { statusCode: 400, body: JSON.stringify('No se recibió ningún archivo CSV.') };
        }

        const fileContentDecoded = Buffer.from(event.body, 'base64').toString('utf-8');
        
        const fileName = `catalog-upload-${context.awsRequestId}.csv`;
        await s3Client.send(new PutObjectCommand({
            Bucket: S3_BUCKET_NAME, Key: fileName, Body: fileContentDecoded, ContentType: 'text/csv'
        }));
        
        if (!redisClient.isOpen) {
            await redisClient.connect();
        }

        const lines = fileContentDecoded.trim().split('\n');
        const headers = lines[0].split(',').map(h => h.trim());
        const services = lines.slice(1).map(line => {
            const values = line.split(',').map(v => v.trim());
            const service = {};
            headers.forEach((header, index) => { service[header] = values[index]; });
            return service;
        });

        const oldKeys = [];
        for await (const key of redisClient.scanIterator({ MATCH: 'service:*' })) {
            oldKeys.push(key);
        }
        if(oldKeys.length > 0) { await redisClient.del(oldKeys); }
        
        const pipeline = redisClient.multi();
        services.forEach(service => {
            if (service.id) {
                const key = `service:${service.id}`;
                const entries = Object.entries(service).flat();
                pipeline.hSet(key, ...entries); // Sintaxis corregida
            }
        });
        await pipeline.exec();

        return {
            statusCode: 200,
            headers: { "Access-Control-Allow-Origin": "*" },
            body: JSON.stringify(`Catálogo actualizado. Archivo guardado como ${fileName}`)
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