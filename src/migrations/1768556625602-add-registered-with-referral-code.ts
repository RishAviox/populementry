import { MigrationInterface, QueryRunner } from "typeorm";

export class AddRegisteredWithReferralCode1768556625602 implements MigrationInterface {
    name = 'AddRegisteredWithReferralCode1768556625602'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" ADD "registered_with_referral_code" character varying`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "registered_with_referral_code"`);
    }
}

