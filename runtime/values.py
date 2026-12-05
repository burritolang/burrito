from inspect import signature
from inspect import Parameter
from copy import deepcopy

class ShallowCopy:
    def __init__(self, value):
        self.value = value

def _parameter_metadata(attribute: str, description: str, *parameters: str):
    def decorator(function):
        names = frozenset(parameters)
        declared = signature(function).parameters

        for name in parameters:
            if name not in declared:
                raise ValueError(f"Unknown {description} parameter '{name}' in function '{function.__name__}'.")

        setattr(function, attribute, names)
        return function
    return decorator

def _prepare_arithmetic_result(value):
    if type(value) is list:
        return [deepcopy(element) for element in value]
    elif type(value) is tuple:
        return tuple(deepcopy(element) for element in value)
    else:
        return value

def mutates(*parameters: str):
    return _parameter_metadata("__mutates__", "mutation", *parameters)

def preserves(*parameters: str):
    return _parameter_metadata("__preserves__", "preservation", *parameters)

def _prepare_value(value, preserve: bool = False):
    if type(value) is ShallowCopy:
        return value.value
    if preserve is True:
        return value
    if type(value) in (list, set, dict, tuple):
        return deepcopy(value)
    else:
        return value

def prepare_arguments(function, arguments):
    mutated = getattr(function, "__mutates__", frozenset())
    preserved = getattr(function, "__preserves__", frozenset())
    original = mutated | preserved
    bound = signature(function).bind(*arguments)

    for name, value in bound.arguments.items():
        preserve = name in original
        kind = bound.signature.parameters[name].kind

        if kind == Parameter.VAR_POSITIONAL:
            arguments_list = []
            for argument in value:
                arguments_list.append(_prepare_value(argument, preserve))
            bound.arguments[name] = tuple(arguments_list)
            continue

        bound.arguments[name] = _prepare_value(value, preserve)

    return bound.args

