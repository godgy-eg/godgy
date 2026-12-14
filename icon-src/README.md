# Icon sources

The dashboard build (`dashboard/tools/make_icons.py`) generates the site icons from
the app's launcher assets. The app itself lives in a private repository, so these
PNGs are a copy kept here for the Pages build only. Nothing else in this folder is
published: the workflow copies just `dashboard/dist/` to the site.

If the app icon changes, copy the new files here as well.
