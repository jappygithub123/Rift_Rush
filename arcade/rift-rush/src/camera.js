import { Matrix4, Quaternion, Vector3 } from 'three'

// Follow the course frame, including inverted sections. Interpolating a world
// horizon across the ceiling would reverse the player's left and right.
export function createCameraFrame() {
  const basis = new Matrix4(), target = new Quaternion(), rotation = new Quaternion()
  const back = new Vector3(), up = new Vector3(), right = new Vector3()
  const axes = { up, right, rotation }
  return (pose, seconds, comfort, reset) => {
    back.copy(pose.forward).negate().normalize()
    right.crossVectors(pose.up, back).normalize()
    up.crossVectors(back, right)
    target.setFromRotationMatrix(basis.makeBasis(right, up, back)).normalize()
    if (reset) rotation.copy(target)
    else rotation.slerp(target, 1 - Math.exp(-(comfort ? 9 : 16) * seconds))
    // Preserve the filtered bank while looking along the instantaneous path.
    // Avoid sideways drift into the wall when turning very fast.
    up.set(0, 1, 0).applyQuaternion(rotation)
    right.crossVectors(up, back).normalize()
    up.crossVectors(back, right)
    return axes
  }
}
