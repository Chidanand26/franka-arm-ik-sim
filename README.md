# Franka Arm IK & MuJoCo Simulation

Interactive 3D simulation of a Franka Emika Panda 7-DOF robot arm featuring a closed-form **analytical inverse kinematics** solver, real-time **MuJoCo** physics, and an optional **Gemini vision** loop that detects objects on screen and drives the arm through autonomous pick-and-place.

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-r181-000000?logo=three.js&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![MuJoCo](https://img.shields.io/badge/MuJoCo-WASM-EE4C2C)
![License](https://img.shields.io/badge/License-MIT-green.svg)

---

## Demo

> **Note:** A demo recording has not been captured yet. Record a short screen capture of the
> simulator (dragging the IK gizmo and running a pick-and-place sequence) and save it as
> `https://placehold.co/640x360/1f2937/22d3ee?text=Demo+GIF+--+record+me`, then it will render here:

![Demo](https://placehold.co/640x360/1f2937/22d3ee?text=Demo+GIF+--+record+me)

## Screenshots

> **Note:** Screenshots are placeholders. Add real captures to `docs/screenshots/` (e.g.
> `simulator.png`, `anatomy.png`) and reference them below.

<!-- ![Simulator](https://placehold.co/640x360/1f2937/22d3ee?text=Simulator+Screenshot) -->
<!-- ![Robot Anatomy](https://placehold.co/640x360/1f2937/22d3ee?text=Arm+Anatomy) -->

---

## Features

All features below are implemented in this repository:

- **Analytical inverse kinematics** — closed-form 7-DOF IK solver for the Franka Panda
  (`FrankaAnalyticalIK.ts`), based on the geometric method of He & Liu. Returns all valid
  joint configurations for a target end-effector pose and a chosen redundancy parameter.
- **Redundancy resolution** — the 7th joint (`q7`) is scanned over its range and candidate
  solutions are ranked by a cost function that balances continuity with the current pose and
  closeness to a neutral "home" pose (`IkSystem.ts`).
- **MuJoCo physics simulation** — the arm and scene run in a real MuJoCo engine compiled to
  WebAssembly; physics state is synced frame-by-frame to the renderer (`MujocoSim.ts`).
- **Interactive drag** — a Three.js `TransformControls` gizmo lets you drag/rotate the IK
  target in 3D; the solver continuously updates joint targets to follow it (`IkSystem.ts`).
- **Sequence animation** — a state machine drives the arm through a pick-and-place sequence
  (hover, open, lower, grasp, lift, move, drop, return home) using joint-space interpolation
  (`SequenceAnimator.ts`).
- **AI-assisted detection (Gemini)** — an optional loop captures the canvas, sends it to the
  Gemini API with a prompt, parses returned 2D boxes/points/masks, projects them into 3D, and
  hands the targets to the sequence animator (`App.tsx`, `RenderSystem.ts`).
- **Robot anatomy / inspection UI** — sidebar and overlays showing live end-effector
  position/orientation and per-component information (`components/`).

## Tech Stack

| Layer        | Technology                                  |
|--------------|---------------------------------------------|
| Language     | TypeScript                                  |
| Rendering    | Three.js (r181)                             |
| Physics      | MuJoCo compiled to WebAssembly (`mujoco-js`)|
| UI           | React 19, Framer Motion, lucide-react       |
| AI (optional)| Google Gemini via `@google/genai`           |
| Build / dev  | Vite 6                                       |

## Robotics Background

### Forward vs. inverse kinematics

- **Forward kinematics (FK)** maps a set of joint angles to the resulting position and
  orientation of the end effector. It is a direct, single-valued computation.
- **Inverse kinematics (IK)** is the opposite and harder problem: given a desired
  end-effector pose, find joint angles that achieve it. Solutions may be multiple, unique, or
  nonexistent (unreachable).

IK is often solved iteratively (e.g. Jacobian-based). This project instead uses an
**analytical (closed-form)** solver: it computes joint angles directly from geometry, with no
iteration, returning the full set of valid configurations.

### The Franka Emika Panda (7-DOF)

The Panda is a 7-degree-of-freedom arm. A standard 6-DOF arm has exactly enough joints to
reach an arbitrary pose; the Panda's **extra (7th) joint makes it redundant**, meaning a
continuum of joint configurations can reach the same end-effector pose. The solver handles
this by treating one joint angle (`q7`) as a free **redundancy parameter** that is swept to
enumerate solutions, which are then ranked for the best fit.

### DH parameters used by the solver

The analytical solver derives its geometry from the Panda's Denavit–Hartenberg parameters.
The exact constants used in `FrankaAnalyticalIK.ts` (meters / radians) are:

| Symbol | Value (m) | Meaning                                   |
|--------|-----------|-------------------------------------------|
| d1     | 0.333     | Base to shoulder offset                   |
| d3     | 0.316     | Link offset (joints 2→4)                  |
| d5     | 0.384     | Link offset (joints 4→6)                  |
| dF     | 0.107     | Flange offset                             |
| a4     | 0.0825    | Link length at joint 4                     |
| a5     | -0.0825   | Link length at joint 5 (signed per DH)    |
| a7     | 0.088     | Link length at joint 7                     |
| dEE    | 0.10      | Flange → tool-center-point offset (scene) |

Joint limits enforced by the solver (radians):

| Joint | q1     | q2     | q3     | q4     | q5     | q6      | q7     |
|-------|--------|--------|--------|--------|--------|---------|--------|
| min   | -2.8973| -1.7628| -2.8973| -3.0718| -2.8973| -0.0175 | -2.8973|
| max   |  2.8973|  1.7628|  2.8973| -0.0698|  2.8973|  3.7525 |  2.8973|

The solver works wrist-back: it locates frame 7 and frame 6 from the target pose, solves the
elbow angle `q4` via the law of cosines on the shoulder–elbow–wrist triangle (rejecting
unreachable targets via the triangle inequality), then resolves `q6`, `q1`/`q2`, `q3`, and
`q5` geometrically, discarding any candidate that violates a joint limit.

> Reference: Y. He and S. Liu, *"Analytical Inverse Kinematics for Franka Emika Panda – a
> Geometrical Solver for 7-DOF Manipulators with Unconventional Design."* The implementation
> here follows that geometric method.

## Architecture

`MujocoSim` is the central orchestrator. It owns the MuJoCo WASM model/data and wires together
the rendering, IK, interaction, and animation subsystems, syncing physics to graphics each
frame.

```
                         ┌───────────────────────────┐
                         │          App.tsx           │
                         │  React UI · Gemini loop ·  │
                         │  capture → detect → target │
                         └─────────────┬─────────────┘
                                       │ commands / targets
                                       ▼
                         ┌───────────────────────────┐
                         │         MujocoSim          │
                         │   (central orchestrator)   │
                         │  MuJoCo WASM model + data   │
                         └──┬─────────┬─────────┬─────┘
                            │         │         │
              step physics  │         │ sync    │ drive joints
                            ▼         ▼         ▼
         ┌────────────────┐  ┌──────────────┐  ┌──────────────────┐
         │  RenderSystem  │  │   IkSystem   │  │ SequenceAnimator │
         │ Three.js scene │  │  analytical  │  │  pick-and-place  │
         │ geoms · lights │◄─┤  IK + drag   │◄─┤  state machine   │
         │ project2DTo3D  │  │  gizmo       │  │  (joint interp)  │
         └────────────────┘  └──────┬───────┘  └──────────────────┘
                                    │ calls
                                    ▼
                         ┌───────────────────────────┐
                         │   FrankaAnalyticalIK.ts    │
                         │  closed-form 7-DOF solver  │
                         └───────────────────────────┘
```

- **RenderSystem** builds Three.js meshes from MuJoCo geoms (via `rendering/GeomBuilder.ts`),
  manages camera/lights/shadows, and projects 2D detections to 3D world points.
- **IkSystem** owns the draggable target gizmo and calls `FrankaAnalyticalIK` each update to
  convert the target pose into joint commands, handling redundancy resolution.
- **SequenceAnimator** sequences pick-and-place phases and interpolates joint angles, using
  `IkSystem` to reach each waypoint.
- **RobotLoader** fetches the MJCF (XML) scene/assets and writes them into the WASM
  filesystem. Supporting utilities: `MatMath.ts`, `DragStateManager.ts`,
  `SelectionManager.ts`, `Reflector.ts`, `CapsuleGeometry.ts`, `utils/StringUtils.ts`.

## Project Structure

```
.
├── App.tsx                  # Main React controller; Gemini detect→pick loop
├── index.tsx                # React entry point
├── index.html
├── MujocoSim.ts             # Central orchestrator (MuJoCo WASM + subsystems)
├── RenderSystem.ts          # Three.js scene, camera, 2D→3D projection
├── RobotLoader.ts           # Loads MJCF/assets into the WASM filesystem
├── IkSystem.ts              # IK target, drag gizmo, redundancy resolution
├── FrankaAnalyticalIK.ts    # Closed-form 7-DOF analytical IK solver
├── SequenceAnimator.ts      # Pick-and-place state machine (joint interp)
├── DragStateManager.ts      # Pointer raycasting / cursor tracking
├── SelectionManager.ts      # Double-click object highlighting
├── MatMath.ts               # Linear-algebra helpers
├── Reflector.ts             # Reflective floor plane
├── CapsuleGeometry.ts       # Capsule primitive geometry
├── components/              # React UI (sidebar, toolbar, selector, anatomy)
├── rendering/GeomBuilder.ts # MuJoCo geom → Three.js geometry factory
├── utils/StringUtils.ts     # Decode WASM C-strings
├── types.ts                 # Shared TypeScript types
├── vite.config.ts
├── tsconfig.json
├── package.json
├── metadata.json
└── docs/                    # Demo GIF and screenshots (placeholders)
```

## Installation

**Prerequisites:** Node.js (18+ recommended).

```bash
# 1. Install dependencies
npm install

# 2. (Optional) configure the Gemini API key for AI-assisted detection
cp .env.example .env
#   then edit .env and set GEMINI_API_KEY=...

# 3. Start the dev server (http://localhost:3000)
npm run dev
```

Build and preview a production bundle:

```bash
npm run build
npm run preview
```

### About `GEMINI_API_KEY`

The key is **only needed for the AI-assisted detection feature**. The 3D simulation,
analytical IK, the interactive drag gizmo, and MuJoCo physics all run **without any API key**.

`vite.config.ts` reads `GEMINI_API_KEY` (or `GEMINI_API_KEY_DMSA` if set) at build time and
exposes it to the client as `process.env.API_KEY`, which `App.tsx` passes to `GoogleGenAI`.
Because Vite inlines this value into the client bundle, treat it as a development convenience —
do not ship a production build containing a private key. The key is read from a local `.env`
file that is git-ignored; only `.env.example` (with a placeholder) is committed.

## Usage / Controls

- **Orbit / zoom / pan** — drag and scroll in the 3D viewport (OrbitControls).
- **Move the IK target** — drag the transform gizmo to translate/rotate the target pose; the
  arm solves IK and follows it in real time.
- **Toolbar** — play/pause the simulation, reset, toggle dark mode, and show/hide the sidebar.
- **AI detection (optional, requires API key)** — type a prompt (e.g. "red cubes"), choose a
  detection type (2D boxes / points / segmentation masks), and run it; detections are overlaid
  on the captured view and projected into 3D as pick targets.
- **Pick-and-place** — trigger the sequence to have the arm pick detected objects and place
  them into the tray.
- **Anatomy tab** — inspect the robot's components and live end-effector pose.

## Future Improvements

- Add automated tests verifying IK solutions against forward kinematics (round-trip accuracy).
- Surface the redundancy parameter (`q7`) as a live UI slider to visualize the null-space.
- Record and commit `https://placehold.co/640x360/1f2937/22d3ee?text=Demo+GIF+--+record+me` and real screenshots.
- Move the Gemini call behind a small backend proxy so the API key is never shipped to clients.
- Support additional robot models beyond the Franka Panda.

## Contributing

Contributions are welcome. Please open an issue to discuss substantial changes first, then
submit a pull request. Keep changes focused and described clearly.

## License

This project is licensed under the [MIT License](LICENSE).

## Author

**Chidanand S Karennavar**
GitHub: [@Chidanand26](https://github.com/Chidanand26)
