# Jump F-V Profile

Simple iPad-friendly web app for field force-velocity profiling from unloaded and loaded squat jumps.

## Run

```powershell
python -m http.server 8000
```

Open `http://127.0.0.1:8000/` on the same machine. For iPad use, host the folder on a computer on the same Wi-Fi network and open the computer's local network address in Safari, then use Share > Add to Home Screen.

The app includes a service worker, so Safari can cache the interface for offline use after it has loaded once. Athlete/test data remains stored in that browser unless exported.

## Workflow

1. Create or select an athlete.
2. Enter body mass, lower-limb length, and initial squat height. Push-off distance is calculated automatically.
3. Create a test session.
4. Enter external load and jump height for each unloaded/loaded squat jump.
5. Save the test and select previous tests in Test History to overlay them.

Data is stored in browser `localStorage`. Use Export data for backup or transfer, and Import data to restore it on another device.

## Calculations

Each jump uses body mass, external load, calculated push-off distance, and jump height:

- Mean force: `system mass * g * (1 + jump height / push-off distance)`
- Mean velocity: `sqrt(g * jump height / 2)`
- Mean power: `force * velocity`

Push-off distance is calculated as `lower-limb length - initial squat height`. Body height is stored only as descriptive athlete metadata.

The app fits a linear force-velocity relationship across valid loads and reports `F0`, `V0`, `Pmax`, relative values, and slope.
It also reports `R²` for the linear fit and compares the athlete's relative slope `Sfv` against the editable `Sfv opt` target for the test.

Interpretation rules:

- `R² >= 0.95`: excellent fit
- `R² 0.90-0.95`: acceptable fit
- `R² 0.80-0.90`: questionable fit
- `R² < 0.80`: poor fit

For the profile direction, the app compares `abs(Sfv / Sfv opt) * 100`:

- `< 90%`: force to develop
- `90-110%`: balanced profile
- `> 110%`: velocity to develop

The chart draws the athlete's measured force-velocity line, the target `Sfv opt` line, and dashed `±10%` target-slope boundaries. Target lines are anchored to the measured `Pmax`, so they show the target orientation for the athlete's current power output.

## VALD Jump Mat

Direct VALD integration is not included because it depends on access to VALD's export/API pathway. The app supports manual jump-height entry and CSV import for files with columns named like `load` and `jump height`.
