SELECT 'CREATE DATABASE deadair_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'deadair_test')\gexec
