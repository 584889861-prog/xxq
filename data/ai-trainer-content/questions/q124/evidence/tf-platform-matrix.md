# 平台与硬件边界

- URL: https://www.tensorflow.org/install/pip
- 逐字证据："Currently there is no official GPU support for running TensorFlow on MacOS."；macOS CPU 安装命令为 `pip install tensorflow`。
- 逐字证据："TensorFlow 2.10 was the last TensorFlow release that supported GPU on native-Windows." Windows 原生 CPU 仍可安装。
- 逐字证据：Linux/WSL2 使用 `tensorflow[and-cuda]`，并通过 `tf.config.list_physical_devices('GPU')` 验证。
