import { DataSource } from 'typeorm';
import path from 'path'
import config from '../config/config'
import logger from '../common/logger';
import { SnakeNamingStrategy } from './db-snake-naming-strategy';

// Enable SSL for RDS (non-localhost connections)
const isRDS = config.DB.HOST && config.DB.HOST !== 'localhost' && !config.DB.HOST.startsWith('127.0.0.1') && !config.DB.HOST.startsWith('postgres');

export const AppDataSource = new DataSource({
    type: 'postgres',
    host: config.DB.HOST,
    port: Number(config.DB.PORT) || 5432,
    username: config.DB.USERNAME,
    password: config.DB.PASSWORD,
    database: config.DB.NAME,
    entities: [path.join(__dirname, '../**/*.model.{ts,js}')],
    migrationsRun: true,
    migrations: [path.join(__dirname, '../migrations/*.{ts,js}')],
    namingStrategy: new SnakeNamingStrategy(),
    synchronize: false,
    ...(isRDS && {
        ssl: {
            rejectUnauthorized: false
        }
    }),
    extra: { max: 20 }, // Maximum number of connections in the pool
});

export const connectDB = async () => {
    try {
        logger.info(`Connecting to database at ${config.DB.HOST}:${config.DB.PORT}`);
        await AppDataSource.initialize();
        logger.info('Database connected');
        await AppDataSource.runMigrations();
        logger.info('Migrations executed');
    } catch (error) {
        logger.error(`'Database connection error: ${error}`);
        process.exit(1);
    }
};
