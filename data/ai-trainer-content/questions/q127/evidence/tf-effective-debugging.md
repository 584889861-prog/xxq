# TensorFlow Effective TF2 — Debugging

Source: https://www.tensorflow.org/guide/effective_tf2

> Use eager execution to run your code step-by-step to inspect shapes, data types and values.

> When debugging, use `tf.config.run_functions_eagerly(True)` to use eager execution inside this code.

Usage boundary: supports the relative debugging advantage of eager execution and the run-functions-eagerly technique; does not claim graph mode is universally impossible to debug.
