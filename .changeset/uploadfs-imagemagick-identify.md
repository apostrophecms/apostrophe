---
"uploadfs": patch
---

Security: the ImageMagick image backend read an image's format, dimensions and orientation from the verbose `identify` output, which also prints metadata the file controls, such as comments. A comment containing a line break could set the file extension recorded for the upload to arbitrary text, which an editor could use to inject markup where the image URL is output. The backend now asks `identify` for exactly the properties it needs. The default `sharp` backend is not affected; the ImageMagick backend is used only when configured with `image: 'imagemagick'` or when `sharp` cannot be loaded (CWE-79, CWE-20, GHSA-qvxp-grr8-882c).

Thanks to [glenaster](https://github.com/glenaster) for reporting the vulnerability.
