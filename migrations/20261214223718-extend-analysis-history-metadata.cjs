'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      // PostgreSQL permits multiple legacy rows with a NULL session_key.
      await sequelize.query(`
        ALTER TABLE analyses
          ADD COLUMN session_key UUID,
          ADD COLUMN result_version SMALLINT NOT NULL DEFAULT 1,
          ADD CONSTRAINT analyses_user_session_unique UNIQUE (user_id, session_key),
          ADD CONSTRAINT analyses_result_version_check CHECK (result_version >= 1)
      `, { transaction });

      await sequelize.query(`
        ALTER TABLE dataset_profiles
          ALTER COLUMN filename DROP NOT NULL,
          ADD COLUMN dataset_fingerprint BYTEA,
          ADD CONSTRAINT dataset_profiles_fingerprint_length_check
            CHECK (dataset_fingerprint IS NULL OR octet_length(dataset_fingerprint) = 32)
      `, { transaction });
    });
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      // Refuse rollback if restoring NOT NULL would require inventing filenames.
      await sequelize.query(`
        ALTER TABLE dataset_profiles
          ALTER COLUMN filename SET NOT NULL,
          DROP CONSTRAINT dataset_profiles_fingerprint_length_check,
          DROP COLUMN dataset_fingerprint
      `, { transaction });

      await sequelize.query(`
        ALTER TABLE analyses
          DROP CONSTRAINT analyses_user_session_unique,
          DROP CONSTRAINT analyses_result_version_check,
          DROP COLUMN result_version,
          DROP COLUMN session_key
      `, { transaction });
    });
  }
};
