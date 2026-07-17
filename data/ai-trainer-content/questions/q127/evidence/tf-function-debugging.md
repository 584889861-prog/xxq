# TensorFlow tf.function guide — Debugging

Source: https://www.tensorflow.org/guide/function

> `tf.print` calls will execute every time, and can help you track down intermediate values during execution.

> To assist in the debugging process, you can call `tf.config.run_functions_eagerly(True)` to globally disable and reenable `tf.function`.

Usage boundary: supports concrete TF2 debugging practices and the fact that tf.function tracing/graphs add a debugging mode boundary.
