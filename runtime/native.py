import inspect
from diagnostics.errors import ArgumentCountError
from runtime.values import prepare_arguments

class NativeFunction:
    def __init__(self, name, function):
        self.name = name
        self.function = function

    def invoke(self, arguments, manager):
        signature = inspect.signature(self.function)
        parameters = list(signature.parameters.values())
        positional = []
        for parameter in parameters:
            if parameter.kind in (
                    inspect.Parameter.POSITIONAL_ONLY,
                    inspect.Parameter.POSITIONAL_OR_KEYWORD
            ):
                positional.append(parameter)

        required = 0
        for parameter in positional:
            if parameter.default is inspect.Parameter.empty:
                required += 1

        maximum = len(positional)
        received = len(arguments)

        has_varargs = False
        for parameter in parameters:
            if parameter.kind == inspect.Parameter.VAR_POSITIONAL:
                has_varargs = True
                break

        if received < required or (received > maximum and has_varargs is False):
            manager.raise_error(
                ArgumentCountError,
                self.name,
                expected=required if received < required else maximum,
                received=received)

        prepared = prepare_arguments(self.function, arguments)
        return self.function(*prepared)
