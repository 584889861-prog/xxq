# wheel、ABI 与隔离环境

- URL: https://www.tensorflow.org/install/pip
- 逐字证据："Create a virtual environment with venv"，随后要求激活环境并升级 pip。
- 逐字证据："Then, install TensorFlow with pip." CPU 与 GPU 命令按平台分支。
- 推断（基于 Python wheel 兼容规则）：不同 Python 解释器/ABI、操作系统和 CPU 架构应各自选择兼容 wheel；同一 venv 不能任意混装彼此不兼容版本。
