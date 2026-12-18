package expo.modules.mahfazatipin

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

class MahfazatiPinModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MahfazatiPin")
    AsyncFunction("derive") { pin: String, salt: String, rounds: Int ->
      require(pin.matches(Regex("[0-9]{4,6}")) && salt.matches(Regex("[0-9a-fA-F]{32}")))
      require(rounds in 1..1000000)
      val bytes = ByteArray(16) { i -> salt.substring(2 * i, 2 * i + 2).toInt(16).toByte() }
      val password = pin.toCharArray()
      val spec = PBEKeySpec(password, bytes, rounds, 256)
      password.fill(0.toChar())
      try {
        val key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
        try {
          key.joinToString("") { (it.toInt() and 255).toString(16).padStart(2, '0') }
        } finally {
          key.fill(0)
        }
      } finally {
        spec.clearPassword()
        bytes.fill(0)
      }
    }
  }
}
