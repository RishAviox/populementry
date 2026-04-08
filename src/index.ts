import 'reflect-metadata';
import dotenv from 'dotenv';
dotenv.config();

import server from './server';
import { connectDB } from './lib/db';
import logger from './common/logger';
import { Server } from 'http';

import './cron-jobs';

const port = process.env.PORT || 8000;

(async () => {
    let httpServer: Server;

    try {
        // Connect to the database
        await connectDB();

        // Start the Express server
        httpServer = server.listen(port, () => {
            logger.info(`Server running on port ${port}`);
        });

        // Handle shutdown gracefully on SIGINT or SIGTERM
        const shutdown = async () => {
            logger.info('Shutting down application...');

            try {
                // Close the HTTP server gracefully
                await new Promise<void>((resolve, reject) => {
                    httpServer.close((err) => {
                        if (err) {
                            reject(err);
                        } else {
                            resolve();
                        }
                    });
                });
                logger.info('HTTP server closed');
            } catch (error) {
                logger.error(`Error while closing HTTP server: ${error}`);
            }

            // Exit the process
            process.exit(0);
        };

        // Listen for process shutdown signals
        process.on('SIGINT', shutdown);
        process.on('SIGTERM', shutdown);
    } catch (error) {
        // Log the error and exit the process if server startup fails
        logger.error(`Error starting server: ${error}`);
        process.exit(1);
    }
})();
