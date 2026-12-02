# Lift Log: gym tracker with Strava sync

Lift Log is a web app you install on your iPhone home screen. Once installed, it opens full-screen like a normal app and works offline at the gym. You don't need a Mac, Xcode or an Apple developer account.

## What it does
- **Log workouts.** Add exercises, enter weight and reps, and tick off each set. Your sets from last time are filled in for you.
- **Next-weight suggestions.** If you hit all your reps last time, Lift Log suggests adding a step (2.5 kg / 5 lb by default; change it in **Settings → Progression**). Tap **Use** to apply it.
- **Warm-up sets.** Tap **Add warm-ups** for a ramp up to your working weight, or tap a set's number to mark it as a warm-up. Warm-ups don't count toward volume, charts or PRs.
- **RPE.** Turn on **Settings → Track RPE** to rate how hard each set felt (6–10).
- **Supersets.** Tap **Superset with next** to join exercises you do back to back. The rest timer waits until you finish the last exercise in the group.
- **Bodyweight exercises.** Pull-ups, chin-ups, dips, push-ups and hanging leg raises take extra weight, or tap **Added weight** to switch to **Assisted**. Mark your own exercises as bodyweight when you create them or on their page.
- **Plate calculator.** Tap the bar icon on an exercise to see which plates go on each side. Set your bar and the plates you own in **Settings → Plates**.
- **Rest timer.** It starts when you tick off a set and beeps when the rest is over.
- **Progress.** Your weekly streak and a calendar of the last 18 weeks, workouts and volume per week, sets per muscle group against your recent average, and a chart for each exercise (estimated 1RM, top set, volume, best reps). It also shows your personal records and marks a PR when you beat one.
- **Bodyweight log.** Log your weight on the Progress tab to see the trend. Charts for bodyweight exercises then count your full load.
- **Strava.** Each workout is posted as a *Weight Training* activity with every set in the description. This can happen automatically or with one tap.
- **Apple Health.** Each workout can be saved to Health through a shortcut you build once, with an estimate of the calories you burned. This can happen automatically or with one tap.
- **Routines.** Save the workouts you do often (like *Push* or *Legs*) with their exercises and set counts, then start one with a tap. Weights and reps are filled in from your last session. Make one with **+ New** on the Workouts tab, or tap **Save as routine** on a finished workout.
- **Repeat a workout** to run the same session again. You can also export and restore backups, use kg or lb, and add your own exercises.

## 1. Put it online (free, about 5 minutes)

You only need to do this once. Pick one of these options.

**Option A: GitHub Pages**
1. Create a free account at github.com and make a new **public** repository, for example `liftlog`.
2. Choose **Add file → Upload files** and upload everything in this folder, including the `icons` folder.
3. In the repository, go to **Settings → Pages**. Set *Source* to **Deploy from a branch**, the branch to `main`, and the folder to `/ (root)`, then click Save.
4. After about a minute the app is live at `https://YOUR-USERNAME.github.io/liftlog/`.

**Option B: Netlify Drop**
On a computer, open https://app.netlify.com/drop and drag this folder onto the page. Netlify gives you an address such as `https://something.netlify.app`. Sign up so the site stays online.

## 2. Install it on your iPhone
Open your app's address in **Safari** and tap **Share → Add to Home Screen**. From then on, always open Lift Log from the home-screen icon.

## 3. Connect Strava (one time)
1. Go to https://www.strava.com/settings/api and create an app. Any name, category and website will do.
2. Set **Authorization Callback Domain** to your app's domain only, with no `https://` and no path. For example:
   `your-username.github.io` or `something.netlify.app`.
3. In Lift Log, open **Settings → Strava**, paste the **Client ID** and **Client Secret**, then tap **Connect with Strava**. When Strava asks, allow it to upload activities.

Your keys and Strava login are stored only on your phone. A new Strava API app is limited to your own account, which is all a personal tracker needs.

## 4. Apple Health (optional)
Web apps can't write to Apple Health directly. Instead, Lift Log sends each workout to a shortcut you build once in the **Shortcuts** app, and the shortcut saves it to Health as a *Traditional Strength Training* workout.

1. In Shortcuts, create a new shortcut named **Lift Log to Health**. You can use another name if you also enter it in Lift Log under **Settings → Apple Health**.
2. Add **Get Dictionary from Input** and set it to use the **Shortcut Input**.
3. Add **Get Dictionary Value** three times: for the keys `start`, `minutes` and `calories`.
4. Add **Log Workout** and set the type to **Traditional Strength Training**. Tap the arrow to show more fields, then set the date to `start`, the duration to `minutes` minutes, the calories to `calories` kcal, and the distance to 0. Shortcuts needs a value in every field.
5. In Lift Log, open a finished workout and tap **Send to Apple Health**. Allow access to Health when iOS asks.

To send every workout when you finish it, turn on **Settings → Apple Health → Send automatically when I finish**. If you use Strava too, Lift Log uploads to Strava first and then opens Shortcuts.

The shortcut also receives `end`, `sets`, `volume`, `unit`, `name` and `notes` (the full set list), so you can add more steps, such as saving the notes to the Notes app.

**About the calories.** Web apps can't read your Apple Watch, so `calories` is an estimate of active calories: (MET − 1) × bodyweight in kg × hours. The MET (intensity) goes from 3.5 for long rests to 6 for short rests and supersets, based on how many work sets you do per minute. Set it to Light, Moderate or Hard yourself in **Settings → Calories**. Lift Log uses your latest logged bodyweight (or 75 kg if you haven't logged one). If you record the workout on your Apple Watch instead, don't also send it from Lift Log, or Health will count it twice.

## Your data
All workouts are saved on your phone. iOS keeps data for home-screen apps, but it's still worth using **Settings → Export backup** now and then. You can restore that file on any device.

## Files
- `index.html`, `styles.css` and `app.js`: the app itself. It's plain JavaScript with no build step.
- `sw.js`: offline support.
- `manifest.webmanifest` and `icons/`: what makes it installable.
