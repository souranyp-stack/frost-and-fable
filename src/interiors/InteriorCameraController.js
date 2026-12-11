// Camera preferences for small rooms. Going in, the third-person camera moves closer (rooms are a
// few metres across) and its obstruction tests switch to the room's walls and ceiling; coming
// out, the viewer's own outdoor distance comes back. First person needs nothing special.
export class InteriorCameraController {
  constructor(cameras) {
    this.cameras = cameras;
    this.outdoorDistance = null;
    this.outdoorFov = null;
    // far enough back, and wide enough, that the room and what's in it share the frame with her
    // (the walls and tall furniture still pull the camera in wherever they are closer; it then
    // rises instead of closing on her back, and sits over her right shoulder: see
    // CameraController.indoorFraming)
    this.indoorDistance = 3.8;
    this.indoorFov = 62;
  }

  /** During the walk through the door: no obstruction pull-in, ease toward the room distance. */
  doorway(goingIn) {
    const e = this.cameras.explore;
    if (goingIn) {
      this.outdoorDistance ??= e.distance;
      e.distance = this.indoorDistance;
      this.outdoorFov ??= this.cameras.camera.fov;
      this.cameras.setFov(this.indoorFov);
    } else if (this.outdoorDistance != null) {
      e.distance = this.outdoorDistance;
      this.outdoorDistance = null;
      if (this.outdoorFov != null) this.cameras.setFov(this.outdoorFov);
      this.outdoorFov = null;
    }
    this.cameras.setCollision(null);
  }

  /** Each frame: obstruction tests use whatever space the camera is in. */
  use(collision) {
    if (this.cameras.collision !== collision) this.cameras.setCollision(collision);
  }

  /** Each frame: how much of the indoor framing to apply (none on the doorway rail). */
  framing(dt, indoors) {
    const e = this.cameras.explore;
    if (!indoors) e.indoor = Math.max(0, e.indoor - dt * 3);
    else e.indoor = Math.min(1, e.indoor + dt * 1.5);
  }
}
