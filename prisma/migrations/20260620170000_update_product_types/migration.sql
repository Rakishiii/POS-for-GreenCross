UPDATE "Medicine"
SET "product_type" = 'Cosmetic',
    "category" = 'Other',
    "classification" = 'N/A',
    "dosage_form" = 'N/A'
WHERE "product_type" IN ('Perfume', 'Skincare');

UPDATE "Medicine"
SET "product_type" = 'Herbal',
    "category" = 'Other',
    "classification" = 'N/A',
    "dosage_form" = 'N/A'
WHERE "product_type" = 'Supplement';
