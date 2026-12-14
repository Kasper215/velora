# Velora: storage and error logs

## Character and world images

Docker keeps uploads in its persistent `velora_data` volume by default. To use an S3-compatible bucket (AWS S3, Cloudflare R2, Backblaze B2, or another compatible provider), copy the corresponding values into the project root `.env` and set:

```dotenv
MEDIA_STORAGE=s3
AWS_STORAGE_BUCKET_NAME=your-bucket
AWS_ACCESS_KEY_ID=your-access-key
AWS_SECRET_ACCESS_KEY=your-secret-key
AWS_S3_ENDPOINT_URL=https://your-s3-endpoint
AWS_S3_REGION_NAME=auto
AWS_QUERYSTRING_AUTH=1
AWS_S3_ADDRESSING_STYLE=path
```

For AWS S3, the endpoint may be left blank and the bucket region should be set in `AWS_S3_REGION_NAME`. For a provider that serves files through a public custom domain, set `AWS_S3_CUSTOM_DOMAIN` and configure that provider's access policy for the intended visibility. Keep the bucket private and signed URLs enabled unless public image access is intended. Restart with `docker compose up -d --build` after changing the storage settings. New profile, character, and world images then go directly to the bucket. Existing files in `velora_data` remain untouched; copy them once with:

```powershell
docker compose exec backend python manage.py migrate_media_to_s3
```

The command skips files already present in the bucket and reports local files it could not find. It does not delete local originals.

## Viewing logs

```powershell
docker compose logs -f backend frontend
```

Backend entries include time, severity, logger, and request ID. Server errors include the HTTP method and route template. The browser reports a small allow-listed category/code for chat, image, world generation, and uncaught frontend failures. Message text, request bodies, prompts, credentials, and stack traces from the browser are not sent. Django server-side exception traces remain in backend container logs. `LOG_LEVEL` and `DJANGO_LOG_LEVEL` control verbosity.
