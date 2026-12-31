-- Jalankan sekali di database yang TIDAK memakai synchronize (mis. production).
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS pos varchar(16);
