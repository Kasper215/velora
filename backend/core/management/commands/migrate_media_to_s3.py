from pathlib import Path

from django.core.files import File
from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import ImageField

from core.models import Character, Profile, World


class Command(BaseCommand):
    help = "Copy existing profile, character, and world images from MEDIA_ROOT to the configured S3 storage."

    def handle(self, *args, **options):
        from django.conf import settings

        if settings.MEDIA_STORAGE != "s3":
            raise CommandError("Set MEDIA_STORAGE=s3 and configure the bucket before running this command.")

        copied = skipped = missing = 0
        models = (Profile, Character, World)
        for model in models:
            image_fields = [field for field in model._meta.get_fields() if isinstance(field, ImageField)]
            for field in image_fields:
                queryset = model._default_manager.exclude(**{field.name: ""}).only("pk", field.name)
                for instance in queryset.iterator():
                    stored_name = getattr(instance, field.name).name
                    if not stored_name or default_storage.exists(stored_name):
                        skipped += 1
                        continue

                    local_path = Path(settings.MEDIA_ROOT) / stored_name
                    if not local_path.is_file():
                        missing += 1
                        continue

                    try:
                        with local_path.open("rb") as source:
                            new_name = default_storage.save(stored_name, File(source, name=local_path.name))
                        if new_name != stored_name:
                            with transaction.atomic():
                                instance = model._default_manager.select_for_update().get(pk=instance.pk)
                                setattr(instance, field.name, new_name)
                                instance.save(update_fields=[field.name])
                        copied += 1
                    except Exception as error:
                        raise CommandError("An image could not be copied to S3; check bucket connectivity and permissions.") from error

        self.stdout.write(self.style.SUCCESS(
            f"Media migration finished: copied={copied}, already_in_bucket={skipped}, missing_locally={missing}."
        ))
