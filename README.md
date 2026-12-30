# Reframe

Add one image and download correctly sized versions for the platforms you pick, each under a file size limit. Everything happens in the visitor's browser: images are never uploaded.

## Publish it with Vercel

1. In Vercel, choose **Add New > Project** and pick this GitHub repository.
2. Leave every setting as it is and press **Deploy**.

Vercel's main address shows whatever is on the `main` branch. Later changes to `main` publish by themselves.

## Change something

- **Platform sizes:** the `PRESETS` list near the top of `app.js`.
- **Words on screen:** mostly `index.html`; warnings and errors are in `app.js`.
- **Colours and spacing:** `styles.css`.
- **First-screen picture:** replace `assets/sample.jpg`, keeping the same name.

The font is Schibsted Grotesk, used under the licence in `assets/schibsted-grotesk-LICENSE.txt`.
