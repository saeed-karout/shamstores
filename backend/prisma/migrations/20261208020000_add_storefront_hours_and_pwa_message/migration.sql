ALTER TABLE `Restaurant`
  ADD COLUMN `pwaPromptMessage` VARCHAR(280) NULL,
  ADD COLUMN `openingHours` JSON NULL;

ALTER TABLE `Store`
  ADD COLUMN `pwaPromptMessage` VARCHAR(280) NULL,
  ADD COLUMN `openingHours` JSON NULL;
