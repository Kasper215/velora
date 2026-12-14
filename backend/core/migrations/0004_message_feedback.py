from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0003_profile_adult_confirmed_profile_nsfw_enabled_and_more")]

    operations = [
        migrations.AddField(
            model_name="message",
            name="feedback",
            field=models.CharField(blank=True, choices=[("like", "Нравится"), ("dislike", "Не нравится")], max_length=7),
        ),
    ]
