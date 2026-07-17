TensorFlow 官方 tf.function 指南说明装饰器会把 Python 函数转换为 TensorFlow Graph，并在输入签名变化时重新 tracing；调试时可先在 eager 模式运行。

