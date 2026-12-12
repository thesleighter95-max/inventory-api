# Warehouse Photo Index — Backup

This Apps Script is isolated to the Backup project and the dedicated Warehouse Only Drive folder.

## IDs already configured in the script
- Spreadsheet: BACKUP - WAREHOUSE PHOTO INDEX
- Spreadsheet ID: 1drjPDDq8GD44WmlNtU0C1LAQ0J1dkLUd0FSipsnJq-w
- Drive folder: PDA MINI - FOTO DISPLAY
- Folder ID: 158mGDPBeqND53FZlxQ8iweruONvfPlgF
- Sheet tab: PHOTO_INDEX

## One-time setup
1. Open https://script.google.com/ and create a standalone Apps Script project.
2. Copy all contents of `warehouse-photo-index.gs` into `Code.gs`.
3. In Project Settings → Script Properties, add `WAREHOUSE_PHOTO_INDEX_SECRET` with a long random value. Do not send the value in chat.
4. Run `setupWarehousePhotoIndex` once and approve the Google permissions.
5. Deploy → New deployment → Web app:
   - Execute as: Me
   - Who has access: Anyone
6. Copy the Web App URL. Do not publish the secret.

## Initial index
After deployment, run the sync action from a trusted server only:
`GET <WEB_APP_URL>?action=sync&secret=<SECRET>`

Then retrieve the index:
`GET <WEB_APP_URL>?action=list&secret=<SECRET>`

The script only reads image files in the configured folder and writes metadata rows. It does not modify, move, share, or delete Drive photos.

## Supported exact matching
- Description containing `Product Code: <code>`
- Legacy filename `DISPLAY_<code>.(jpg|jpeg|png|webp)`
- Arbitrary filenames are skipped rather than guessed.

## Important
This file is only the Apps Script backend source. The Vercel Backup API must be configured with the deployed Web App URL and the same secret before Warehouse Only can consume the index. Do not add these settings to Primary.
