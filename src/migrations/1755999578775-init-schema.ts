import { MigrationInterface, QueryRunner } from "typeorm";

export class InitSchema1755999578775 implements MigrationInterface {
    name = 'InitSchema1755999578775'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."users_funding_tier_enum" AS ENUM('starter', 'mover', 'builder', 'insider', 'backer')`);
        await queryRunner.query(`CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying NOT NULL, "referral_code" character varying NOT NULL, "fname" character varying, "lname" character varying, "referrals" integer NOT NULL DEFAULT '0', "joined_at" TIMESTAMP NOT NULL DEFAULT now(), "priority" bigint NOT NULL DEFAULT '0', "confirmed" boolean NOT NULL DEFAULT false, "last_milestone" integer NOT NULL DEFAULT '0', "last_progress_email_sent" bigint NOT NULL DEFAULT '0', "funded" boolean NOT NULL DEFAULT false, "total_funded_cents" bigint NOT NULL DEFAULT '0', "funding_tier" "public"."users_funding_tier_enum", "funded_at" TIMESTAMP, "match_bonus_tier" character varying, "last_referral_tier" character varying, "last_referral_tier_change" TIMESTAMP, "version" integer NOT NULL, CONSTRAINT "uq_users_email" UNIQUE ("email"), CONSTRAINT "uq_users_referral_code" UNIQUE ("referral_code"), CONSTRAINT "pk_users_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_users_email" ON "users" ("email") `);
        await queryRunner.query(`CREATE INDEX "idx_users_referral_code" ON "users" ("referral_code") `);
        await queryRunner.query(`CREATE INDEX "idx_users_priority" ON "users" ("priority") `);
        await queryRunner.query(`CREATE TABLE "referral" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "referrer_id" uuid, "referred_id" uuid, CONSTRAINT "pk_referral_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_referral_referrer_id" ON "referral" ("referrer_id") `);
        await queryRunner.query(`CREATE INDEX "idx_referral_referred_id" ON "referral" ("referred_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "idx_referral_referrer_id_referred_id" ON "referral" ("referrer_id", "referred_id") `);
        await queryRunner.query(`CREATE TYPE "public"."token_type_enum" AS ENUM('CONFIRMATION', 'ACCESS', 'INVITE')`);
        await queryRunner.query(`CREATE TABLE "token" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "token" character varying(64) NOT NULL, "used" boolean NOT NULL DEFAULT false, "type" "public"."token_type_enum" NOT NULL, "email" character varying, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "expires_at" TIMESTAMP NOT NULL, "user_id" uuid, CONSTRAINT "uq_token_token" UNIQUE ("token"), CONSTRAINT "pk_token_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_token_user_id" ON "token" ("user_id") `);
        await queryRunner.query(`CREATE INDEX "idx_token_token" ON "token" ("token") `);
        await queryRunner.query(`CREATE INDEX "idx_token_used" ON "token" ("used") `);
        await queryRunner.query(`CREATE INDEX "idx_token_type" ON "token" ("type") `);
        await queryRunner.query(`CREATE INDEX "idx_token_expires_at" ON "token" ("expires_at") `);
        await queryRunner.query(`CREATE TYPE "public"."funding_transactions_status_enum" AS ENUM('pending', 'completed', 'failed', 'refunded')`);
        await queryRunner.query(`CREATE TABLE "funding_transactions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "amount_cents" integer NOT NULL, "currency" character varying NOT NULL DEFAULT 'USD', "status" "public"."funding_transactions_status_enum" NOT NULL DEFAULT 'pending', "method" character varying NOT NULL, "metadata" jsonb, "completed_at" TIMESTAMP WITH TIME ZONE, "failed_at" TIMESTAMP WITH TIME ZONE, "refunded_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "user_id" uuid, CONSTRAINT "pk_funding_transactions_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_funding_transactions_amount_cents" ON "funding_transactions" ("amount_cents") `);
        await queryRunner.query(`CREATE INDEX "idx_funding_transactions_status" ON "funding_transactions" ("status") `);
        await queryRunner.query(`CREATE TYPE "public"."funding_ledger_entries_type_enum" AS ENUM('FUND', 'REFUND', 'BONUS', 'ADJUSTMENT')`);
        await queryRunner.query(`CREATE TYPE "public"."funding_ledger_entries_funding_tier_at_time_enum" AS ENUM('starter', 'mover', 'builder', 'insider', 'backer')`);
        await queryRunner.query(`CREATE TABLE "funding_ledger_entries" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "type" "public"."funding_ledger_entries_type_enum" NOT NULL, "amount_cents" bigint NOT NULL, "source_transaction_id" uuid, "funding_tier_at_time" "public"."funding_ledger_entries_funding_tier_at_time_enum", "metadata" jsonb, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "pk_funding_ledger_entries_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_funding_ledger_entries_user_id" ON "funding_ledger_entries" ("user_id") `);
        await queryRunner.query(`CREATE INDEX "idx_funding_ledger_entries_source_transaction_id" ON "funding_ledger_entries" ("source_transaction_id") `);
        await queryRunner.query(`ALTER TABLE "referral" ADD CONSTRAINT "fk_referral_referrer_id_users_id" FOREIGN KEY ("referrer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "referral" ADD CONSTRAINT "fk_referral_referred_id_users_id" FOREIGN KEY ("referred_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "token" ADD CONSTRAINT "fk_token_user_id_users_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "funding_transactions" ADD CONSTRAINT "fk_funding_transactions_user_id_users_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "funding_ledger_entries" ADD CONSTRAINT "fk_funding_ledger_entries_user_id_users_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "funding_ledger_entries" ADD CONSTRAINT "fk_funding_ledger_entries_source_transaction_id_fundin_35310ca0" FOREIGN KEY ("source_transaction_id") REFERENCES "funding_transactions"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "funding_ledger_entries" DROP CONSTRAINT "fk_funding_ledger_entries_source_transaction_id_fundin_35310ca0"`);
        await queryRunner.query(`ALTER TABLE "funding_ledger_entries" DROP CONSTRAINT "fk_funding_ledger_entries_user_id_users_id"`);
        await queryRunner.query(`ALTER TABLE "funding_transactions" DROP CONSTRAINT "fk_funding_transactions_user_id_users_id"`);
        await queryRunner.query(`ALTER TABLE "token" DROP CONSTRAINT "fk_token_user_id_users_id"`);
        await queryRunner.query(`ALTER TABLE "referral" DROP CONSTRAINT "fk_referral_referred_id_users_id"`);
        await queryRunner.query(`ALTER TABLE "referral" DROP CONSTRAINT "fk_referral_referrer_id_users_id"`);
        await queryRunner.query(`DROP INDEX "public"."idx_funding_ledger_entries_source_transaction_id"`);
        await queryRunner.query(`DROP INDEX "public"."idx_funding_ledger_entries_user_id"`);
        await queryRunner.query(`DROP TABLE "funding_ledger_entries"`);
        await queryRunner.query(`DROP TYPE "public"."funding_ledger_entries_funding_tier_at_time_enum"`);
        await queryRunner.query(`DROP TYPE "public"."funding_ledger_entries_type_enum"`);
        await queryRunner.query(`DROP INDEX "public"."idx_funding_transactions_status"`);
        await queryRunner.query(`DROP INDEX "public"."idx_funding_transactions_amount_cents"`);
        await queryRunner.query(`DROP TABLE "funding_transactions"`);
        await queryRunner.query(`DROP TYPE "public"."funding_transactions_status_enum"`);
        await queryRunner.query(`DROP INDEX "public"."idx_token_expires_at"`);
        await queryRunner.query(`DROP INDEX "public"."idx_token_type"`);
        await queryRunner.query(`DROP INDEX "public"."idx_token_used"`);
        await queryRunner.query(`DROP INDEX "public"."idx_token_token"`);
        await queryRunner.query(`DROP INDEX "public"."idx_token_user_id"`);
        await queryRunner.query(`DROP TABLE "token"`);
        await queryRunner.query(`DROP TYPE "public"."token_type_enum"`);
        await queryRunner.query(`DROP INDEX "public"."idx_referral_referrer_id_referred_id"`);
        await queryRunner.query(`DROP INDEX "public"."idx_referral_referred_id"`);
        await queryRunner.query(`DROP INDEX "public"."idx_referral_referrer_id"`);
        await queryRunner.query(`DROP TABLE "referral"`);
        await queryRunner.query(`DROP INDEX "public"."idx_users_priority"`);
        await queryRunner.query(`DROP INDEX "public"."idx_users_referral_code"`);
        await queryRunner.query(`DROP INDEX "public"."idx_users_email"`);
        await queryRunner.query(`DROP TABLE "users"`);
        await queryRunner.query(`DROP TYPE "public"."users_funding_tier_enum"`);
    }

}
